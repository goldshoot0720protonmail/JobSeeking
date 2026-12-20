using JobSeeking;
using System.IO.Compression;
using System.Text.Json;
using System.Text.Json.Nodes;

var directory = Directory.CreateTempSubdirectory();
try
{
    var initial = Catalog.Shared;
    Posting[] Search(Catalog data) => data.Search(data.Periods.Single(p => p.Key == "1m"),
        Catalog.Bureau, "桃園市", "", "", "資訊", false, false);
    if (args.Length > 0)
    {
        var data = initial.Merge(File.ReadAllText(args[0]));
        var jobs = Search(data);
        Console.WriteLine($"{data.AsOf} {data.SyncedAt:u} total={jobs.Length} open={jobs.Count(j => j.IsOpen)}");
        foreach (var job in jobs) Console.WriteLine($"{job.Id} {job.Text("title")} {job.Text("end")} {job.Quota()} {job.Text("reserve")} {job.Text("url")}");
        return;
    }
    const string xml = """
        <ROOT syncedAt="2099-03-31T05:39:31.304Z"><ANNOUNCE_DATE>1880331</ANNOUNCE_DATE>
        <ROW><ORG_NAME>桃園市政府衛生局</ORG_NAME><TITLE>測試</TITLE><WORK_QUALITY>資訊</WORK_QUALITY>
        <WORK_PLACE_TYPE>01-桃園市</WORK_PLACE_TYPE><WORK_ADDRESS>健康促進科</WORK_ADDRESS>
        <DATE_FROM>1880330</DATE_FROM><DATE_TO>1880401</DATE_TO><NUMBER_OF>2</NUMBER_OF>
        <VIEW_URL>https://web3.dgpa.gov.tw/?work_id=99999999999</VIEW_URL></ROW></ROOT>
        """;
    var updated = await initial.Refresh(default, (url, _) =>
        Task.FromResult(url.EndsWith("backup.xml") ? xml : "<broken>"));
    var row = Search(updated).Single();
    if (!row.IsOpen || row.Quota("健康促進科") != 2 || updated.Periods[0].Start != "2099-02-28")
        throw new Exception("日期、名額或科別錯誤");
    if (updated.SyncTime != "13:39:31") throw new Exception("臺灣時間錯誤");
    var nextDay = updated.Merge(xml.Replace("T05:39", "T18:39"));
    if (nextDay.SyncTime != "2099/04/01 02:39:31") throw new Exception("跨日同步缺少日期");
    var requests = 0;
    var recovered = await updated.Refresh(default, (_, _) =>
        ++requests == 1 ? throw new IOException("下載中斷") : Task.FromResult(xml));
    if (requests != 2 || recovered != updated) throw new Exception("下載中斷後未保留同一版本");
    var cancelled = new CancellationToken(true);
    try
    {
        await initial.Refresh(cancelled, (_, _) => throw new Exception("已取消的同步仍發出請求"));
        throw new Exception("取消同步未生效");
    }
    catch (OperationCanceledException) { }
    if (updated.Merge(xml) != updated || updated.Merge(xml.Replace("1880331","1880330")) != updated)
        throw new Exception("重複或過期資料覆蓋清單");
    try { initial.Merge(xml.Replace("web3.", "invalid.")); throw new Exception("接受無效來源"); }
    catch (InvalidDataException) { }
    var changed = updated.Merge(xml.Replace("31.304Z", "32.304Z").Replace(">2</NUMBER_OF>", ">3</NUMBER_OF>"));
    if (Search(changed).Single().Quota("健康促進科") != 3) throw new Exception("同日更新未生效");
    var path = Path.Combine(directory.FullName, "cache.gz");
    updated.Save(path);
    if (Search(initial.Restore(path)).Single().Id != row.Id) throw new Exception("離線快取錯誤");
    // A valid gzip and a plausible row count do not guarantee a usable catalog.
    JsonNode cache;
    using (var input = new GZipStream(File.OpenRead(path), CompressionMode.Decompress))
        cache = JsonNode.Parse(input)!;
    var rows = cache["jobs"]!.AsArray();
    rows.Add(rows[0]!.DeepClone());
    using (var output = new GZipStream(File.Create(path), CompressionLevel.Fastest))
    using (var writer = new Utf8JsonWriter(output))
        cache.WriteTo(writer);
    if (initial.Restore(path) != initial) throw new Exception("重複識別碼的快取未回退");
    File.WriteAllText(path, "broken");
    if (initial.Restore(path) != initial) throw new Exception("損壞快取未回退");
    Console.WriteLine("Sync tests passed");
}
finally { directory.Delete(true); }
