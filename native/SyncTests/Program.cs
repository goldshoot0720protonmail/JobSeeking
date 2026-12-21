using JobSeeking;
using System.IO.Compression;
using System.Text.Json;
using System.Text.Json.Nodes;

var directory = Directory.CreateTempSubdirectory();
try
{
    var initial = Catalog.Shared;
    var food = initial.Search(initial.Periods.Single(p => p.Key == "all"), Catalog.Bureau, "",
        "食品管理暨檢驗科", "", "", false, false);
    var assistant = food.Single(j => j.Id == "191736");
    if (assistant.Selection("resultDate") != "2026/12/18" || assistant.Selection("resultNames") != "正取：從缺"
        || !assistant.Selection("resultUrl").EndsWith("s=2071768", StringComparison.Ordinal)
        || food.Single(j => j.Id == "food1013").Selection("resultUrl") == assistant.Selection("resultUrl"))
        throw new Exception("業務助理錄取結果應只對應同梯次的正確職缺");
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

    SavedJobs Reopen() => new(directory.FullName);
    if (initial.Bookmarks(Reopen()).Length != 0) throw new Exception("未加入收藏時清單應為空白");
    var saved = Reopen();
    saved.Toggle(row);
    if (changed.Bookmarks(saved).Single().Quota() != 3 || initial.Restore(path).Bookmarks(Reopen()).Single().Quota() != 2)
        throw new Exception("收藏未反映同步或離線快取的內容");

    // Legacy files keep one ID per line. Both archive ID formats are still in use.
    var bookmarkPath = Path.Combine(directory.FullName, "bookmarks.txt");
    File.WriteAllLines(bookmarkPath, ["g1050100112", "", "h2017-70768", row.Id, row.Id, "missing"]);
    saved = Reopen();
    var bookmarks = updated.Bookmarks(saved);
    if (saved.Ids.Count != 4 || !bookmarks.Select(j => j.Id).SequenceEqual([row.Id, "h2017-70768", "g1050100112"]))
        throw new Exception("收藏應依加入順序由新到舊顯示，排除重複或缺少的職缺");
    saved.Toggle(bookmarks[2]);
    if (updated.Bookmarks(Reopen()).Length != 2) throw new Exception("移除收藏後重開仍顯示舊職缺");
    saved.Toggle(bookmarks[2]);
    if (!updated.Bookmarks(Reopen()).Select(j => j.Id).SequenceEqual(["g1050100112", row.Id, "h2017-70768"]) ||
        !File.ReadAllLines(bookmarkPath).Contains("missing"))
        throw new Exception("重新收藏應排到最前，且保留這次沒有資料的識別碼");
    var reposted = initial.Merge(xml.Replace("99999999999", "1050100112"));
    var latest = reposted.Bookmarks(Reopen()).Single(j => j.Id == "g1050100112");
    if (!latest.IsOpen || latest.Text("title") != "測試") throw new Exception("重新刊登的職缺應顯示最新公告");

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
