using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Layout;
using Avalonia.Styling;
using Avalonia.Themes.Fluent;

namespace JobSeeking;

public sealed class App : Application
{
    public const string DisplayName = "JobSeeking";

    public App() => Name = DisplayName;

    internal static event Action? NetworkRestored;
    public static void NotifyNetworkRestored() =>
        Avalonia.Threading.Dispatcher.UIThread.Post(() => NetworkRestored?.Invoke());

    public override void Initialize()
    {
        Styles.Add(new FluentTheme());
        RequestedThemeVariant = ThemeVariant.Light;
    }
    private static Control CreateView()
    {
        var message = JobDesign.Label("正在載入職缺資料…", 16, JobDesign.Muted);
        var progress = new ProgressBar { IsIndeterminate = true, Width = 210 };
        var panel = new StackPanel
        {
            HorizontalAlignment = HorizontalAlignment.Center,
            VerticalAlignment = VerticalAlignment.Center,
            Spacing = 16,
            Children =
            {
                new Image { Source = JobDesign.Brand, Width = 56, Height = 56 },
                JobDesign.Label(DisplayName, 25, JobDesign.Ink, true), message, progress
            }
        };
        foreach (var item in panel.Children) item.HorizontalAlignment = HorizontalAlignment.Center;
        var host = new Border { Background = JobDesign.Paper, Child = panel };
        host.Loaded += Load;
        return host;

        async void Load(object? sender, Avalonia.Interactivity.RoutedEventArgs args)
        {
            host.Loaded -= Load;
            try
            {
                var data = await Task.Run(() => Catalog.Shared.Restore(Catalog.CachePath));
                var view = new JobView(new SavedJobs(), data);
                view.Loaded += (_, _) => view.StartSync();
                host.Child = view;
            }
            catch (Exception error)
            {
                progress.IsVisible = false;
                message.Text = "無法載入職缺，請重新啟動應用程式。";
                panel.Children.Add(JobDesign.Label(error.GetBaseException().Message, 13, JobDesign.Muted));
            }
        }
    }

    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            using var icon = typeof(App).Assembly.GetManifestResourceStream("JobSeeking.ico")!;
            desktop.MainWindow = new Window { Title = DisplayName, Width = 1080, Height = 840,
                MinWidth = 350, MinHeight = 440, Icon = new WindowIcon(icon), Content = CreateView() };
        }
        else if (ApplicationLifetime is IActivityApplicationLifetime activity)
            activity.MainViewFactory = CreateView;
        else if (ApplicationLifetime is ISingleViewApplicationLifetime single)
            single.MainView = CreateView();
        base.OnFrameworkInitializationCompleted();
    }
}
