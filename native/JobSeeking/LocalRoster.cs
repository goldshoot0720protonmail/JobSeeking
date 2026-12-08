using System.Text.Json;
using Avalonia.Controls;
using Avalonia.Platform.Storage;

namespace JobSeeking;

internal sealed class LocalRoster(JsonElement metadata)
{
    private readonly JsonElement entry = metadata;
    private static readonly System.Reflection.Assembly Assembly = typeof(LocalRoster).Assembly;
    private static readonly LocalRoster[] All = Read();
    public string Value(string key) => entry.TryGetProperty(key, out var value) ? value.ToString() : "";

    private static LocalRoster[] Read()
    {
        var names = Assembly.GetManifestResourceNames().ToHashSet(StringComparer.Ordinal);
        var rosters = new List<LocalRoster>();
        foreach (var name in names.Where(n => n.StartsWith("rosters.meta.", StringComparison.Ordinal)))
        {
            using var stream = Assembly.GetManifestResourceStream(name)!;
            using var doc = JsonDocument.Parse(stream);
            var roster = new LocalRoster(doc.RootElement.Clone());
            string file = roster.Value("file");
            if (file == Path.GetFileName(file) && names.Contains("rosters.pdf." + file))
                rosters.Add(roster);
        }
        return rosters.ToArray();
    }

    public static LocalRoster[] For(Posting job, string stage) => All.Where(r =>
        job.Agency == Catalog.Bureau && r.Value("stage") == stage &&
        (r.entry.GetProperty("jobs").EnumerateArray().Any(id => id.GetString() == job.Id) ||
         (r.Value("kind") == "official" && r.Value("sourceUrl") == job.Selection(stage + "Pdf")) ||
         (r.entry.GetProperty("wholeNotice").GetBoolean() && job.Selection(stage + "Url") ==
          "https://dph.tycg.gov.tw/News_Content.aspx?n=4221&s=" + r.Value("notice")))).ToArray();

    public async Task OpenAsync(TopLevel top)
    {
        string file = Value("file");
        string directory = Path.Combine(Path.GetTempPath(), "JobSeeking", Value("sha256"));
        Directory.CreateDirectory(directory);
        string path = Path.Combine(directory, file);
        using var original = Assembly.GetManifestResourceStream("rosters.pdf." + file)!;
        var temp = Path.Combine(directory, Path.GetRandomFileName());
        try
        {
            await using (var output = File.Create(temp))
                await original.CopyToAsync(output);
            File.Move(temp, path, true);
        }
        finally { File.Delete(temp); }
        try
        {
            using var item = await top.StorageProvider.TryGetFileFromPathAsync(new Uri(path));
            if (item != null && await top.Launcher.LaunchFileAsync(item)) return;
        }
        catch (Exception) when (top.StorageProvider.CanSave) { }
        if (!top.StorageProvider.CanSave)
            throw new IOException("系統無法開啟 PDF。");
        using var destination = await top.StorageProvider.SaveFilePickerAsync(new FilePickerSaveOptions
            { Title = "儲存本機名單 PDF", SuggestedFileName = file, DefaultExtension = "pdf" });
        if (destination == null) return;
        await using var from = File.OpenRead(path);
        await using var to = await destination.OpenWriteAsync();
        if (to.CanSeek) to.SetLength(0);
        await from.CopyToAsync(to);
    }
}
