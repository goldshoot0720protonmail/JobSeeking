using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Layout;
using Avalonia.Styling;
using Avalonia.Themes.Fluent;

namespace JobSeeking;

public sealed class App : Application
{
    public override void Initialize()
    {
        Styles.Add(new FluentTheme());
        RequestedThemeVariant = ThemeVariant.Light;
    }
    private static Control CreateView(bool desktop = false)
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
                JobDesign.Label("職缺索引", 25, JobDesign.Ink, true), message, progress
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
                var data = await Task.Run(() => desktop ? Catalog.Shared.Restore(Catalog.CachePath) : Catalog.Shared);
                var view = new JobView(new SavedJobs(), data);
                host.Child = view;
                if (desktop && TopLevel.GetTopLevel(host) is Window window) view.StartSync(window);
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
            desktop.MainWindow = new Window { Title = "職缺索引", Width = 1080, Height = 840,
                MinWidth = 350, MinHeight = 440, Icon = new WindowIcon(icon), Content = CreateView(true) };
        }
        else if (ApplicationLifetime is IActivityApplicationLifetime activity)
            activity.MainViewFactory = () => CreateView();
        else if (ApplicationLifetime is ISingleViewApplicationLifetime single)
            single.MainView = CreateView();
        base.OnFrameworkInitializationCompleted();
    }
}
