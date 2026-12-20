namespace JobSeeking;

// Store only posting identifiers, separately from the bundled catalog and rosters.
internal sealed class SavedJobs
{
    private readonly string path;
    // Keep the existing file order (oldest first), even after removals and re-additions.
    private readonly List<string> ids = [];
    public IReadOnlyList<string> Ids => ids;
    public bool Temporary { get; private set; }
    public bool Contains(Posting job) => ids.Contains(job.Id);

    public SavedJobs(string? directory = null)
    {
        directory ??= Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "JobSeeking");
        path = Path.Combine(directory, "bookmarks.txt");
        try
        {
            if (File.Exists(path))
                ids.AddRange(File.ReadAllLines(path).Where(id => !string.IsNullOrWhiteSpace(id)).Distinct(StringComparer.Ordinal));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Temporary = true;
        }
    }

    public void Toggle(Posting job)
    {
        if (!ids.Remove(job.Id)) ids.Add(job.Id);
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
