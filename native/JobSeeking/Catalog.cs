using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace JobSeeking;

internal sealed class Posting
{
    private readonly JsonElement row;
    internal JsonElement Source => row;
    private readonly string agencyKey;
    private readonly string areaKey;
    private readonly string titleKey;
    private readonly string qualifications;
    private string? work;
    public string Id { get; }
    public string Agency { get; }
    public string Date { get; }
    public string[] Departments { get; }
    public bool IsOpen { get; }
    public int Distance { get; }

    public Posting(JsonElement source, string asOf, int referenceDay)
    {
        row = source.Clone();
        Id = Text("id");
        Agency = Text("org");
        agencyKey = Catalog.Normalize(Agency);
        areaKey = Catalog.Normalize(Text("area"));
        titleKey = Catalog.Normalize(Text("title"));
        qualifications = Catalog.Normalize(Text("qual"));
        Departments = row.TryGetProperty("departments", out var units)
            ? units.EnumerateObject().Select(unit => unit.Name).ToArray() : [];
        var start = Text("start");
        var end = Text("end");
        Date = start.Length > 0 ? start : end;
        IsOpen = row.TryGetProperty("current", out var current) && current.GetBoolean()
            && string.CompareOrdinal(start, asOf) <= 0 && string.CompareOrdinal(end, asOf) >= 0;
        Distance = DateOnly.TryParseExact(end, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var deadline)
            && deadline.Year < 2910 ? Math.Abs(deadline.DayNumber - referenceDay) : int.MaxValue;
    }

    public bool Qualifies(string[] terms) => terms.All(qualifications.Contains);
    private string Work => work ??= Catalog.Normalize($"{Text("title")} {Text("label")} {Text("duties")}");
    public bool Matches(string agency, string area, string department, string title, string[] terms, bool includeWork) =>
        agencyKey.Contains(agency) && areaKey.Contains(area) && InDepartment(department) && titleKey.Contains(title)
        && (includeWork ? terms.All(t => qualifications.Contains(t) || Work.Contains(t)) : Qualifies(terms));

    public string Text(string key) => row.TryGetProperty(key, out var value) ? value.ToString() : "";
    public string Selection(string key)
    {
        if (row.TryGetProperty("selection", out var stage) && stage.TryGetProperty(key, out var value))
            return value.ToString();
        return Agency == Catalog.Bureau && Catalog.BureauUpdates.TryGetProperty(Id, out var fields)
            && fields.TryGetProperty(key, out var field) ? field.ToString() : "";
    }
    public int? Quota(string department = "")
    {
        JsonElement value;
        if (department.Length > 0 && department != Catalog.Unknown)
        {
            if (!row.TryGetProperty("departments", out var units) || !units.TryGetProperty(department, out value)) return null;
        }
        else if (!row.TryGetProperty("quota", out value)) return null;
        return int.TryParse(value.ToString(), out var count) ? count : null;
    }
    public bool InDepartment(string department) => department.Length == 0 ||
        (department == Catalog.Unknown ? Departments.Length == 0 : Departments.Contains(department));
}

internal record Period(string Key, string Label, string Start)
{
    public override string ToString() => Label;
}

internal sealed partial class Catalog
{
    public const string Bureau = "桃園市政府衛生局";
    public const string Unknown = "科別未載明";
    internal static readonly JsonElement BureauUpdates = ReadBureauUpdates();
    private static JsonElement ReadBureauUpdates()
    {
        using var updates = Read("bureau-updates.json");
        return updates.RootElement.GetProperty("selections").Clone();
    }
    public static readonly Catalog Shared = new();
    private readonly Posting[] jobs;
    private readonly (string Year, string Through, Lazy<Posting[]> Rows)[] history;
    public readonly string AsOf;
    public readonly Period[] Periods;
    public readonly string[] Units;
    public static string Normalize(string text) => text.Normalize(NormalizationForm.FormKC).ToLowerInvariant().Replace('臺','台');
    public static string[] Terms(string query) => Regex.Split(Normalize(query).Trim(), @"[\s,，、]+").Where(t => t.Length > 0).ToArray();
    private static JsonDocument Read(string name)
    {
        using var stream = typeof(Catalog).Assembly.GetManifestResourceStream(name)!;
        if (!name.EndsWith(".gz", StringComparison.Ordinal)) return JsonDocument.Parse(stream);
        using var gzip = new GZipStream(stream, CompressionMode.Decompress);
        return JsonDocument.Parse(gzip);
    }
    private Catalog(DateOnly? date = null, DateTimeOffset? synced = null, IEnumerable<JsonElement>? rows = null)
    {
        using var report = Read("report.json");
        SyncedAt = synced ?? report.RootElement.GetProperty("lastSyncedAt").GetDateTimeOffset();
        AsOf = date?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? report.RootElement.GetProperty("asOf").GetString()!;
        Periods = report.RootElement.GetProperty("ranges").EnumerateArray()
            .Select(r => new Period(r[0].GetString()!,r[1].GetString()!,r[2].GetString()!)).ToArray();
        if (date is { } day)
            Periods = Periods.Select(p => p.Key == "all" ? p : p with
            {
                Start = day.AddMonths(p.Key.EndsWith('m') ? -int.Parse(p.Key[..^1]) : -12 * int.Parse(p.Key))
                    .ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            }).ToArray();
        var referenceDay = DateOnly.ParseExact(AsOf, "yyyy-MM-dd", CultureInfo.InvariantCulture).DayNumber;
        Posting[] Load(string name)
        {
            using var data = Read(name);
            return data.RootElement.EnumerateArray().Select(row => new Posting(row, AsOf, referenceDay)).ToArray();
        }
        jobs = rows?.Select(row => new Posting(row, AsOf, referenceDay)).ToArray() ?? Load("jobs.json");
        history = report.RootElement.GetProperty("history").EnumerateArray().Select(file =>
        {
            var year = file.GetProperty("year").GetString()!;
            return (year, file.GetProperty("through").GetString()!,
                new Lazy<Posting[]>(() => Load($"history.{year}.json.gz")));
        }).ToArray();
        Units = jobs.SelectMany(j => j.Departments).Distinct().Order().ToArray();
    }

    private IEnumerable<Posting> InPeriod(Period p, bool bureauOnly = false)
    {
        IEnumerable<Posting> source = jobs;
        if (!bureauOnly)
            source = source.Concat(history.Where(file => string.CompareOrdinal(file.Through, p.Start) >= 0)
                .SelectMany(file => file.Rows.Value));
        return source.Where(j =>
            string.CompareOrdinal(j.Date,p.Start) >= 0 && string.CompareOrdinal(j.Date,AsOf) <= 0);
    }

    // Same partition keys as src/history.js. Official IDs use the ROC year.
    private static string? ArchiveYear(string id)
    {
        if (Regex.IsMatch(id, @"^g[0-9]{10}$"))
            return (1911 + int.Parse(id.AsSpan(1, 3), CultureInfo.InvariantCulture)).ToString(CultureInfo.InvariantCulture);
        return Regex.IsMatch(id, @"^h[0-9]{4}-") ? id[1..5] : null;
    }

    public Posting[] Bookmarks(SavedJobs saved)
    {
        if (saved.Ids.Count == 0) return [];
        var missing = saved.Ids.ToHashSet(StringComparer.Ordinal);
        var found = new Dictionary<string, Posting>(StringComparer.Ordinal);
        var start = Periods.Single(p => p.Key == "all").Start;
        void Collect(Posting[] rows)
        {
            foreach (var job in rows)
            {
                if (!missing.Remove(job.Id)) continue;
                if (string.CompareOrdinal(job.Date, start) >= 0 && string.CompareOrdinal(job.Date, AsOf) <= 0)
                    found.Add(job.Id, job);
                if (missing.Count == 0) break;
            }
        }

        // Prefer the latest posting if the same ID also appears in an archive.
        Collect(jobs);
        if (missing.Count > 0)
        {
            var years = missing.Select(ArchiveYear).ToHashSet();
            foreach (var file in history)
                if (years.Contains(file.Year)) Collect(file.Rows.Value);
        }
        return saved.Ids.Reverse().Where(found.ContainsKey).Select(id => found[id]).ToArray();
    }

    public Posting[] Search(Period period, string agency, string area, string department, string title, string query, bool byQuota, bool includeWork)
    {
        var org = Normalize(agency).Trim();
        var place = Normalize(area).Trim();
        var jobTitle = Normalize(title).Trim();
        var terms = Terms(query);
        return InPeriod(period, org == Normalize(Bureau)).Where(j => j.Matches(org, place, department, jobTitle, terms, includeWork))
            .OrderBy(j => byQuota ? 0 : j.Distance)
            .ThenByDescending(j => j.Quota(department))
            .ThenByDescending(j => j.Date, StringComparer.Ordinal)
            .ThenBy(j => j.Id, StringComparer.Ordinal).ToArray();
    }

    public IEnumerable<(string Unit, int Matches, int Total)> Summarize(Period period, string query)
    {
        var terms = Terms(query);
        var counts = new Dictionary<string, (int Matches, int Total)>();
        void Count(string unit, bool hit)
        {
            var previous = counts.GetValueOrDefault(unit);
            counts[unit] = (previous.Matches + (hit ? 1 : 0), previous.Total + 1);
        }
        foreach (var job in InPeriod(period, bureauOnly: true))
        {
            if (job.Agency != Bureau) continue;
            var hit = job.Qualifies(terms);
            Count("", hit);
            if (job.Departments.Length == 0) Count(Unknown, hit);
            foreach (var unit in job.Departments) Count(unit, hit);
        }
        foreach (var unit in Units.Where(u => u.EndsWith('科')).Prepend("").Append(Unknown))
        {
            var count = counts.GetValueOrDefault(unit);
            yield return (unit, count.Matches, count.Total);
        }
    }
}
