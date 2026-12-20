using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Interactivity;
using Avalonia.Threading;

namespace JobSeeking;

internal sealed partial class JobView
{
    private string? syncStatus;

    internal void StartSync()
    {
        var window = TopLevel.GetTopLevel(this) as Window;
        var mobile = window == null
            ? Application.Current?.TryGetFeature(typeof(IActivatableLifetime)) as IActivatableLifetime
            : null;
        var lifetime = new CancellationTokenSource();
        var token = lifetime.Token;
        var timer = new DispatcherTimer { Interval = TimeSpan.FromHours(1) };
        var due = DateTimeOffset.MinValue;
        bool busy = false;
        timer.Tick += Check;
        if (window != null) window.Activated += Check;
        if (mobile != null)
        {
            mobile.Activated += Check;
            mobile.Deactivated += Pause;
        }
        Unloaded += Stop;
        Check(null, EventArgs.Empty);

        void Pause(object? sender, ActivatedEventArgs args)
        {
            if (args.Kind == ActivationKind.Background) timer.Stop();
        }

        void Stop(object? sender, RoutedEventArgs args)
        {
            Unloaded -= Stop;
            timer.Stop();
            if (window != null) window.Activated -= Check;
            if (mobile != null)
            {
                mobile.Activated -= Check;
                mobile.Deactivated -= Pause;
            }
            lifetime.Cancel();
            lifetime.Dispose();
        }

        async void Check(object? sender, EventArgs args)
        {
            if (token.IsCancellationRequested) return;
            var remaining = due - DateTimeOffset.UtcNow;
            if (sender != timer && remaining > TimeSpan.Zero)
            {
                if (!timer.IsEnabled)
                {
                    timer.Interval = remaining;
                    timer.Start();
                }
                return;
            }
            if (busy) return;
            busy = true;
            due = DateTimeOffset.UtcNow.AddHours(1);
            timer.Stop();
            timer.Interval = TimeSpan.FromHours(1);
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
            catch (InvalidDataException)
            {
                syncStatus = "同步未完成";
                due = DateTimeOffset.MinValue;
            }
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
