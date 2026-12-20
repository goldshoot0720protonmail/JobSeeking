using Avalonia.Controls;
using Avalonia.Threading;

namespace JobSeeking;

internal sealed partial class JobView
{
    private string? syncStatus;

    internal void StartSync(Window window)
    {
        var lifetime = new CancellationTokenSource();
        var token = lifetime.Token;
        var timer = new DispatcherTimer { Interval = TimeSpan.FromHours(1) };
        var due = DateTimeOffset.MinValue;
        bool busy = false;
        timer.Tick += Check;
        window.Activated += Check;
        window.Closed += (_, _) =>
        {
            timer.Stop();
            window.Activated -= Check;
            lifetime.Cancel();
            lifetime.Dispose();
        };
        Check(null, EventArgs.Empty);

        async void Check(object? sender, EventArgs args)
        {
            if (busy || token.IsCancellationRequested || (sender != timer && DateTimeOffset.UtcNow < due)) return;
            busy = true;
            due = DateTimeOffset.UtcNow.AddHours(1);
            timer.Stop();
            timer.Start();
            syncStatus = "同步中…";
            RenderHero();
            try
            {
                var previous = catalog;
                var next = await Task.Run(() => previous.Refresh(token), token);
                if (token.IsCancellationRequested) return;
                syncStatus = "";
                if (next == previous) return;
                ApplyCatalog(next);
                try { await Task.Run(() => next.Save(Catalog.CachePath)); }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                {
                    syncStatus = "未能儲存快取";
                }
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested) { }
            catch (InvalidDataException) { syncStatus = "同步未完成"; }
            finally
            {
                busy = false;
                if (!token.IsCancellationRequested) RenderHero();
            }
        }
    }

    private void ApplyCatalog(Catalog next)
    {
        var key = (period.SelectedItem as Period)?.Key;
        var unit = SelectedDepartment;
        var offset = scroll.Offset;
        editing = true;
        catalog = next;
        period.ItemsSource = next.Periods;
        period.SelectedItem = next.Periods.FirstOrDefault(p => p.Key == key) ?? next.Periods[0];
        var units = new[] { "全部科別" }.Concat(next.Units).Append(Catalog.Unknown).ToArray();
        department.ItemsSource = units;
        department.SelectedIndex = Math.Max(0, Array.IndexOf(units, unit));
        editing = false;
        Change(resetPage: false);
        if (detail != null && next.Find(detail.Id) is { } updated)
        {
            detail = updated;
            RenderHeader();
            scroll.Content = DetailPage(updated);
        }
        Restore(offset);
    }
}
