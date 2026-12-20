using Android.App;
using Android.Content.PM;
using Android.Net;
using Avalonia.Android;

namespace JobSeeking.Android;

[Activity(
    Theme = "@style/Theme.AppCompat.Light.NoActionBar",
    MainLauncher = true,
    ConfigurationChanges = ConfigChanges.Orientation | ConfigChanges.ScreenSize | ConfigChanges.UiMode)]
public class MainActivity : AvaloniaMainActivity
{
    private ConnectivityManager? connectivity;
    private NetworkListener? listener;

    protected override void OnStart()
    {
        base.OnStart();
        connectivity = GetSystemService(ConnectivityService) as ConnectivityManager;
        if (connectivity == null) return;
        using var request = new NetworkRequest.Builder().AddCapability(NetCapability.Internet)!.Build()!;
        listener = new NetworkListener();
        connectivity.RegisterNetworkCallback(request, listener);
    }

    protected override void OnStop()
    {
        if (listener != null) connectivity?.UnregisterNetworkCallback(listener);
        listener = null;
        connectivity = null;
        base.OnStop();
    }

    private sealed class NetworkListener : ConnectivityManager.NetworkCallback
    {
        private readonly HashSet<long> validated = [];

        public override void OnCapabilitiesChanged(Network network, NetworkCapabilities capabilities)
        {
            if (!capabilities.HasCapability(NetCapability.Validated)) validated.Remove(network.NetworkHandle);
            else if (validated.Add(network.NetworkHandle)) App.NotifyNetworkRestored();
        }

        public override void OnLost(Network network) => validated.Remove(network.NetworkHandle);
    }
}
