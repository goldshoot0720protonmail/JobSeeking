namespace JobSeeking;

// Store only posting identifiers, separately from the bundled catalog and rosters.
internal sealed class SavedJobs
{
    private readonly string path;
    private readonly HashSet<string> ids = new(StringComparer.Ordinal);
    public bool Temporary { get; private set; }
    public bool Contains(Posting job) => ids.Contains(job.Id);

    public SavedJobs(string? directory = null)
    {
        directory ??= Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "JobSeeking");
        path = Path.Combine(directory, "bookmarks.txt");
        try
        {
            if (File.Exists(path)) ids.UnionWith(File.ReadAllLines(path));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Temporary = true;
        }
    }

    public void Toggle(Posting job)
    {
        if (!ids.Add(job.Id)) ids.Remove(job.Id);
        if (Temporary) return;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllLines(path + ".tmp", ids);
            File.Move(path + ".tmp", path, true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Temporary = true;
        }
    }
}
