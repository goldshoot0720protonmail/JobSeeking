using Android.App;
using Android.Content.PM;
using Avalonia;
using Avalonia.Android;

namespace JobSeeking.Android;

[Activity(
    Label = "職缺索引",
    Theme = "@style/Theme.AppCompat.Light.NoActionBar",
    MainLauncher = true,
    ConfigurationChanges = ConfigChanges.Orientation | ConfigChanges.ScreenSize | ConfigChanges.UiMode)]
public class MainActivity : AvaloniaMainActivity
{
}
