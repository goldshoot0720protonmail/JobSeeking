using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace JobSeeking;

internal sealed class Posting(JsonElement row)
{
    public string Text(string key) => row.TryGetProperty(key, out var value) ? value.ToString() : "";
    public string Selection(string key) => row.TryGetProperty("selection", out var stage) && stage.TryGetProperty(key, out var value) ? value.ToString() : "";
    public string Id { get; } = row.GetProperty("id").GetString()!;
    public string Agency => Text("org");
    public string Date => Text("start") is { Length: > 0 } start ? start : Text("end");
    public string Qualifications { get; } = Catalog.Normalize(row.GetProperty("qual").ToString());
    public string[] Departments { get; } = row.TryGetProperty("departments", out var units)
        ? units.EnumerateObject().Select(unit => unit.Name).ToArray() : [];
    public bool IsOpen(string asOf) => row.TryGetProperty("current", out var current) && current.GetBoolean()
        && string.CompareOrdinal(Text("start"), asOf) <= 0 && string.CompareOrdinal(Text("end"), asOf) >= 0;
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

internal sealed class Catalog
{
    public const string Bureau = "桃園市政府衛生局";
    public const string Unknown = "科別未載明";
    public static readonly Catalog Shared = new();
    public readonly Posting[] Jobs;
    public readonly string AsOf;
    public readonly Period[] Periods;
    public readonly string[] Units;
    public static string Normalize(string text) => text.Normalize(NormalizationForm.FormKC).ToLowerInvariant().Replace('臺','台');
    public static string[] Terms(string query) => Regex.Split(Normalize(query).Trim(), @"[\s,，、]+").Where(t => t.Length > 0).ToArray();
    private static JsonDocument Read(string name)
    {
        using var stream = typeof(Catalog).Assembly.GetManifestResourceStream(name)!;
        return JsonDocument.Parse(stream);
    }
    private Catalog()
    {
        using var data = Read("jobs.json");
        Jobs = data.RootElement.EnumerateArray().Select(row => new Posting(row.Clone())).ToArray();
        using var report = Read("report.json");
        AsOf = report.RootElement.GetProperty("asOf").GetString()!;
        Periods = report.RootElement.GetProperty("ranges").EnumerateArray()
            .Select(r => new Period(r[0].GetString()!,r[1].GetString()!,r[2].GetString()!)).ToArray();
        Units = Jobs.SelectMany(j => j.Departments).Distinct().Order().ToArray();
    }
    public IEnumerable<Posting> InPeriod(Period p) => Jobs.Where(j =>
        string.CompareOrdinal(j.Date,p.Start) >= 0 && string.CompareOrdinal(j.Date,AsOf) <= 0);
    public int Distance(Posting job) => DateOnly.TryParse(job.Text("end"), out var end) && end.Year < 2910
        ? Math.Abs(end.DayNumber - DateOnly.Parse(AsOf).DayNumber) : int.MaxValue;
}
