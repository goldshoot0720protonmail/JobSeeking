using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace JobSeeking;

// Keep the feed merge usable in trimmed Android and AOT iOS builds.
[JsonSerializable(typeof(JsonObject))]
internal partial class FeedJsonContext : JsonSerializerContext { }

internal sealed partial class Catalog
{
    public DateTimeOffset SyncedAt { get; }
    public DateTimeOffset TaiwanTime => SyncedAt.ToOffset(TimeSpan.FromHours(8));
    public string SyncTime => TaiwanTime.ToString(
        TaiwanTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) == AsOf ? "HH:mm:ss" : "yyyy/MM/dd HH:mm:ss",
        CultureInfo.InvariantCulture);
    public Posting? Find(string id) => jobs.FirstOrDefault(j => j.Id == id);
    private static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(45) };
    public static string CachePath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "JobSeeking", $"jobs-{Shared.AsOf}-{Shared.SyncedAt.UtcTicks}.json.gz");

    private bool Newer(string day, DateTimeOffset stamp) =>
        string.CompareOrdinal(day, AsOf) > 0 || (day == AsOf && stamp > SyncedAt);

    public Catalog Restore(string path)
    {
        try
        {
            if (!File.Exists(path)) return this;
            using var file = File.OpenRead(path);
            using var gzip = new GZipStream(file, CompressionMode.Decompress);
            using var doc = JsonDocument.Parse(gzip);
            var root = doc.RootElement;
            var day = root.GetProperty("asOf").GetString()!;
            var stamp = root.GetProperty("syncedAt").GetDateTimeOffset();
            var rows = root.GetProperty("jobs");
            if (!Newer(day, stamp) || rows.GetArrayLength() < jobs.Length) return this;
            var ids = new HashSet<string>(StringComparer.Ordinal);
            foreach (var row in rows.EnumerateArray())
            {
                var id = row.GetProperty("id").GetString();
                if (string.IsNullOrWhiteSpace(id) || !ids.Add(id)
                    || string.IsNullOrWhiteSpace(row.GetProperty("org").GetString())
                    || string.IsNullOrWhiteSpace(row.GetProperty("title").GetString())
                    || string.IsNullOrWhiteSpace(row.GetProperty("end").GetString())
                    || !Uri.TryCreate(row.GetProperty("url").GetString(), UriKind.Absolute, out var uri)
                    || uri.Scheme is not ("https" or "http")) return this;
            }
            if (jobs.Any(job => !ids.Contains(job.Id))) return this;
            return new Catalog(DateOnly.ParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture), stamp, rows.EnumerateArray());
        }
        catch (Exception e) when (e is IOException or InvalidDataException or UnauthorizedAccessException
            or JsonException or FormatException or InvalidOperationException or KeyNotFoundException or ArgumentException)
        {
            return this;
        }
    }

    public void Save(string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temp = path + "." + Guid.NewGuid();
        try
        {
            using (var file = File.Create(temp))
            using (var gzip = new GZipStream(file, CompressionLevel.Fastest))
            using (var writer = new Utf8JsonWriter(gzip))
            {
                writer.WriteStartObject();
                writer.WriteString("asOf", AsOf);
                writer.WriteString("syncedAt", SyncedAt);
                writer.WriteStartArray("jobs");
                foreach (var job in jobs) job.Source.WriteTo(writer);
                writer.WriteEndArray();
                writer.WriteEndObject();
            }
            File.Move(temp, path, true);
        }
        finally { File.Delete(temp); }
    }

    public async Task<Catalog> Refresh(CancellationToken token, Func<string, CancellationToken, Task<string>>? read = null)
    {
        read ??= Client.GetStringAsync;
        var best = this;
        string[] urls = [
            "https://job-seeking-three-puce.vercel.app/feeds/official-jobs.xml",
            "https://jobseeking.goldshoot0720-179.workers.dev/feeds/backup.xml"
        ];
        bool valid = false;
        foreach (var url in urls)
        {
            token.ThrowIfCancellationRequested();
            string xml;
            try
            {
                xml = await read(url, token);
            }
            catch (Exception e) when (e is HttpRequestException or IOException or OperationCanceledException)
            {
                token.ThrowIfCancellationRequested();
                continue;
            }
            token.ThrowIfCancellationRequested();
            try
            {
                var next = Merge(xml, out var current);
                if (best.Newer(next.AsOf, next.SyncedAt)) best = next;
                valid |= current;
                if (valid && DateTimeOffset.UtcNow - best.SyncedAt < TimeSpan.FromHours(6)) break;
            }
            catch (Exception e) when (e is InvalidDataException or System.Xml.XmlException or FormatException)
            {
                // An invalid or unavailable primary must not prevent trying the backup.
            }
        }
        if (!valid) throw new InvalidDataException("無法取得有效的職缺清單");
        return best;
    }

    private static string Roc(string? value)
    {
        if (value == null || !Regex.IsMatch(value, "^[0-9]{7}$")) throw new InvalidDataException();
        var date = DateOnly.ParseExact($"{int.Parse(value[..3]) + 1911}{value[3..]}", "yyyyMMdd", CultureInfo.InvariantCulture);
        return date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    }

    private static string? WorkId(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != "https" || uri.Host != "web3.dgpa.gov.tw") return null;
        var id = System.Web.HttpUtility.ParseQueryString(uri.Query)["work_id"];
        return id != null && Regex.IsMatch(id, "^[0-9]+$") ? "g" + id : null;
    }

    // Keep the same local identifiers, enriched fields and deadline overrides as src/jobSync.js.
    public Catalog Merge(string xml) => Merge(xml, out _);

    private Catalog Merge(string xml, out bool current)
    {
        var root = XElement.Parse(xml);
        if (root.Name != "ROOT" || !root.Elements("ROW").Any() ||
            !DateTimeOffset.TryParseExact(root.Attribute("syncedAt")?.Value, "yyyy-MM-dd'T'HH:mm:ss.fff'Z'",
                CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var stamp)) throw new InvalidDataException();
        var day = Roc(root.Element("ANNOUNCE_DATE")?.Value.Trim());
        var newer = Newer(day, stamp);
        current = newer || (day == AsOf && stamp == SyncedAt);
        if (!newer) return this;
        var byWork = new Dictionary<string, Posting>();
        var merged = new Dictionary<string, JsonElement>();
        foreach (var job in jobs)
        {
            byWork[job.Id] = job;
            if ((WorkId(job.Text("official")) ?? WorkId(job.Text("url"))) is {} key)
                byWork[key] = job;
            var source = job.Source;
            if (source.TryGetProperty("current", out var active) && active.ValueKind == JsonValueKind.True)
            {
                var past = JsonObject.Create(source)!;
                past["current"] = false;
                source = JsonSerializer.SerializeToElement(past, FeedJsonContext.Default.JsonObject);
            }
            merged[job.Id] = source;
        }
        var seen = new HashSet<string>();
        foreach (var node in root.Elements("ROW"))
        {
            string Field(string name) => node.Element(name)?.Value.Trim() ?? "";
            var url = Field("VIEW_URL");
            var id = WorkId(url);
            if (id == null || !seen.Add(id) || Field("ORG_NAME") == "" || Field("TITLE") == "") throw new InvalidDataException();
            var start = Roc(Field("DATE_FROM"));
            var end = Roc(Field("DATE_TO"));
            if (string.CompareOrdinal(start, day) > 0 || string.CompareOrdinal(start, "2016-01-01") < 0) continue;
            var old = byWork.GetValueOrDefault(id);
            var row = old == null ? new JsonObject() : JsonObject.Create(old.Source)!;
            var localId = old?.Id ?? id;
            row["id"] = localId;
            row["current"] = true;
            row["org"] = Field("ORG_NAME");
            row["title"] = Field("TITLE");
            row["start"] = start;
            if (old == null || old.Text("noteUrl") == "" || !old.Text("note").Contains("依簡章顯示收件截止日")) row["end"] = end;
            if (old == null || old.Text("reserveLimit") == "" || old.Text("reserve") == "") row["reserve"] = Field("RESERVE_NUM");
            row["kind"] = Field("PERSON_KIND");
            row["series"] = Field("SYSNAM");
            row["grade"] = Field("RANK");
            row["area"] = string.Join(" ", Field("WORK_PLACE_TYPE").Split(',').Select(a => Regex.Replace(a.Trim(), @"^\d+-", "")).Where(a => a != ""));
            row["addr"] = Field("WORK_ADDRESS");
            row["qual"] = Field("WORK_QUALITY");
            row["duties"] = Field("WORK_ITEM");
            row["contact"] = Field("CONTACT_METHOD");
            row["email"] = Field("VITAE_EMAIL");
            if (old == null || old.Text("url") == "") row["url"] = url;
            else if (old.Text("url") != url) row["official"] = url;
            int? quota = int.TryParse(Field("NUMBER_OF"), NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : null;
            row["quota"] = quota;
            if (old?.Departments.Length == 1 && old.Quota() != quota)
                row["departments"]![old.Departments[0]] = quota;
            else if (row["departments"] == null && Field("ORG_NAME") == Bureau)
                AddDepartments(row, Field("CONTACT_METHOD"), Field("WORK_ADDRESS"), quota);
            merged[localId] = JsonSerializer.SerializeToElement(row, FeedJsonContext.Default.JsonObject);
        }
        return new Catalog(DateOnly.ParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture), stamp, merged.Values);
    }

    private static void AddDepartments(JsonObject row, string contact, string address, int? quota)
    {
        const string units = "健康促進科|疾病管制科|食品管理暨檢驗科|醫事管理科|長期照護科|心理健康科|藥政管理暨稽查科|綜合企劃科|人事室|會計室|秘書室|政風室|新屋區衛生所";
        var first = Regex.Split(contact.Normalize(NormalizationForm.FormKC), @"\n\s*二[、.]")[0];
        var posts = first[..Math.Min(35, first.Length)].Contains("本次甄選")
            ? Regex.Matches(first, @"\([一二三四五六七八九十]+\)\s*(" + units + ")").Select(m => m.Groups[1].Value).ToArray() : [];
        var names = posts.Length > 0 ? posts : Regex.Matches(address.Normalize(NormalizationForm.FormKC), units).Select(m => m.Value).ToArray();
        if (names.Length == 0) return;
        var departments = new JsonObject();
        var distinct = names.Distinct().ToArray();
        foreach (var name in distinct)
            departments[name] = distinct.Length == 1 ? quota : posts.Length == quota ? posts.Count(p => p == name) : null;
        row["departments"] = departments;
    }
}
