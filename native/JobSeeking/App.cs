using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.ApplicationLifetimes;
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
    public override void OnFrameworkInitializationCompleted()
    {
        if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime desktop)
        {
            using var icon = typeof(App).Assembly.GetManifestResourceStream("JobSeeking.ico")!;
            desktop.MainWindow = new Window { Title = "職缺索引", Width = 1080, Height = 840,
                MinWidth = 350, MinHeight = 440, Icon = new WindowIcon(icon), Content = new JobView() };
        }
        else if (ApplicationLifetime is IActivityApplicationLifetime activity)
            activity.MainViewFactory = () => new JobView();
        else if (ApplicationLifetime is ISingleViewApplicationLifetime single)
            single.MainView = new JobView();
        base.OnFrameworkInitializationCompleted();
    }
}
