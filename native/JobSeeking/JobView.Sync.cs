using System.Net.NetworkInformation;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Interactivity;
using Avalonia.Threading;

namespace JobSeeking;

internal sealed partial class JobView
{
    private bool syncing;
    private string? syncWarning;
    private Action? retrySync;
    private bool cachePending;

    internal void StartSync()
    {
        var window = TopLevel.GetTopLevel(this) as Window;
        var mobile = window == null
            ? Application.Current?.TryGetFeature(typeof(IActivatableLifetime)) as IActivatableLifetime
            : null;
        var lifetime = new CancellationTokenSource();
        var token = lifetime.Token;
        var timer = new DispatcherTimer();
        var due = DateTimeOffset.MinValue;
        var foreground = true;
        var failures = 0;
        timer.Tick += Check;
        if (window != null)
        {
            window.Activated += Resume;
            NetworkChange.NetworkAddressChanged += AddressChanged;
        }
        if (mobile != null)
        {
            mobile.Activated += Resume;
            mobile.Deactivated += Pause;
        }
        App.NetworkRestored += Reconnect;
        Unloaded += Stop;
        retrySync = () => Check(null, EventArgs.Empty);
        Check(null, EventArgs.Empty);

        void AddressChanged(object? sender, EventArgs args) => Dispatcher.UIThread.Post(Reconnect);

        void Reconnect()
        {
            if (failures > 0) Check(null, EventArgs.Empty);
        }

        void Pause(object? sender, ActivatedEventArgs args)
        {
            if (args.Kind != ActivationKind.Background) return;
            foreground = false;
            timer.Stop();
        }

        void Resume(object? sender, EventArgs args)
        {
            foreground = true;
            if (syncing || token.IsCancellationRequested) return;
            var remaining = due - DateTimeOffset.UtcNow;
            if (failures > 0 || remaining <= TimeSpan.Zero) Check(null, EventArgs.Empty);
            else Schedule(remaining);
        }

        void Schedule(TimeSpan delay)
        {
            timer.Stop();
            if (!foreground || token.IsCancellationRequested) return;
            timer.Interval = delay;
            timer.Start();
        }

        void Stop(object? sender, RoutedEventArgs args)
        {
            Unloaded -= Stop;
            timer.Stop();
            App.NetworkRestored -= Reconnect;
            retrySync = null;
            if (window != null)
            {
                window.Activated -= Resume;
                NetworkChange.NetworkAddressChanged -= AddressChanged;
            }
            if (mobile != null)
            {
                mobile.Activated -= Resume;
                mobile.Deactivated -= Pause;
            }
            lifetime.Cancel();
            lifetime.Dispose();
        }

        async void Check(object? sender, EventArgs args)
        {
            if (!foreground || syncing || token.IsCancellationRequested) return;
            timer.Stop();
            syncing = true;
            RenderHero();
            try
            {
                var previous = catalog;
                var next = await Task.Run(() => previous.Refresh(token), token);
                if (token.IsCancellationRequested) return;
                failures = 0;
                syncWarning = null;
                if (next != previous)
                {
                    ApplyCatalog(next);
                    cachePending = true;
                }
                if (cachePending)
                {
                    try
                    {
                        await Task.Run(() => next.Save(Catalog.CachePath), token);
                        cachePending = false;
                    }
                    catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                    {
                        syncWarning = "已更新，無法儲存離線資料";
                    }
                }
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested) { }
            catch (InvalidDataException)
            {
                failures++;
                syncWarning = catalog == Catalog.Shared ? "同步未完成，顯示內建資料" : "同步未完成，保留上次資料";
            }
            finally
            {
                if (!token.IsCancellationRequested)
                {
                    syncing = false;
                    var delay = failures switch
                    {
                        0 => TimeSpan.FromHours(1),
                        1 => TimeSpan.FromSeconds(30),
                        2 => TimeSpan.FromMinutes(2),
                        _ => TimeSpan.FromMinutes(10)
                    };
                    due = DateTimeOffset.UtcNow + delay;
                    Schedule(delay);
                    RenderHero();
                }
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
