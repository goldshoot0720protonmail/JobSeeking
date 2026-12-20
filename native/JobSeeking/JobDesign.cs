using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Media.Imaging;
using Path = Avalonia.Controls.Shapes.Path;

namespace JobSeeking;

internal static class JobDesign
{
    public static readonly IBrush Ink = Brush.Parse("#152843"), Text = Brush.Parse("#374A66"),
        Muted = Brush.Parse("#5D6E85"), Paper = Brush.Parse("#F5F7FB"), Line = Brush.Parse("#DFE6F0"),
        Outline = Brush.Parse("#C5D1E3"), Blue = Brush.Parse("#215DDA"), Sky = Brush.Parse("#E9F1FF"),
        Green = Brush.Parse("#10794E"), Mint = Brush.Parse("#E2F7EC");
    public static readonly Bitmap Brand = Load("Brand.png"), Skyline = Load("Skyline.png");

    private static Bitmap Load(string name)
    {
        using var stream = typeof(JobDesign).Assembly.GetManifestResourceStream(name)!;
        return new Bitmap(stream);
    }

    public const string SearchIcon = "M18 10 A8 8 0 1 1 2 10 A8 8 0 1 1 18 10 M16 16 L22 22";
    public const string ResetIcon = "M3 4 V10 H9 M3 10 A9 9 0 1 1 5 18";
    public const string FilterIcon = "M2 6 H6 M10 6 H22 M2 12 H14 M18 12 H22 M2 18 H6 M10 18 H22 M6 4 H10 V8 H6 Z M14 10 H18 V14 H14 Z M6 16 H10 V20 H6 Z";
    public const string BookmarkIcon = "M5 4 Q5 2 7 2 H17 Q19 2 19 4 V22 L12 17 L5 22 Z";
    public const string ExternalIcon = "M14 3 H21 V10 M11 13 L21 3 M10 5 H5 Q3 5 3 7 V19 Q3 21 5 21 H17 Q19 21 19 19 V14";
    public const string ArrowLeft = "M21 12 H3 M11 4 L3 12 L11 20";
    public const string CalendarIcon = "M4 5 H20 Q22 5 22 7 V20 Q22 22 20 22 H4 Q2 22 2 20 V7 Q2 5 4 5 M2 10 H22 M7 2 V7 M17 2 V7";
    public const string LocationIcon = "M12 22 Q3 14 4 9 A8 8 0 0 1 20 9 Q21 14 12 22 M15 9 A3 3 0 1 1 9 9 A3 3 0 1 1 15 9";
    public const string BuildingIcon = "M2 22 H22 M4 22 V9 H9 M9 22 V2 H20 V22 M13 6 H16 M13 10 H16 M13 14 H16 M13 18 H16";
    public const string HospitalIcon = "M6 22 V3 H18 V22 M6 9 H2 V22 H22 V9 H18 M12 6 V12 M9 9 H15 M10 22 V16 H14 V22";
    public const string HeartIcon = "M3 12 C-1 5 7 -1 12 6 C17 -1 25 5 21 12 L12 22 L3 12 M2 12 H7 L9 9 L12 15 L15 9 L17 12 H22";
    public const string ChartIcon = "M3 2 V21 H22 M8 15 V10 M13 15 V4 M18 15 V8";
    public const string GridIcon = "M3 3 H10 V10 H3 Z M14 3 H21 V10 H14 Z M3 14 H10 V21 H3 Z M14 14 H21 V21 H14 Z";
    public const string ListIcon = "M3 5 H5 M9 5 H21 M3 12 H5 M9 12 H21 M3 19 H5 M9 19 H21";

    public static Viewbox Icon(string data, IBrush color, double size = 18, bool fill = false)
    {
        var path = new Path
        {
            Data = StreamGeometry.Parse(data),
            Stroke = color,
            StrokeThickness = 1.8,
            StrokeLineCap = PenLineCap.Round,
            StrokeJoin = PenLineJoin.Round,
            Fill = fill ? color : null
        };
        return new Viewbox
        {
            Width = size,
            Height = size,
            VerticalAlignment = VerticalAlignment.Center,
            Child = new Canvas { Width = 24, Height = 24, Children = { path } }
        };
    }

    // Android's regular face can render missing glyphs for Traditional Chinese.
    public static FontWeight BodyWeight => OperatingSystem.IsAndroid() ? FontWeight.Medium : FontWeight.Normal;

    public static TextBlock Label(string text, double size = 15, IBrush? color = null, bool bold = false) => new()
    {
        Text = text,
        FontSize = size,
        Foreground = color ?? Ink,
        TextWrapping = TextWrapping.Wrap,
        FontWeight = bold ? FontWeight.SemiBold : BodyWeight,
        VerticalAlignment = VerticalAlignment.Center
    };

    public static TextBlock Heading(string text) => Label(text, 19, Ink, true);

    public static StackPanel Row(double gap, params Control[] items)
    {
        var row = new StackPanel { Orientation = Orientation.Horizontal, Spacing = gap, VerticalAlignment = VerticalAlignment.Center };
        foreach (var item in items) row.Children.Add(item);
        return row;
    }

    public static Grid Columns(string widths, double gap, params Control[] items)
    {
        var grid = new Grid { ColumnDefinitions = new ColumnDefinitions(widths), ColumnSpacing = gap };
        for (int i = 0; i < items.Length; i++) Place(grid, items[i], i);
        return grid;
    }

    public static void Place(Grid grid, Control child, int column, int row = 0, int span = 1)
    {
        Grid.SetRow(child, row);
        Grid.SetColumn(child, column);
        Grid.SetColumnSpan(child, span);
        grid.Children.Add(child);
    }

    public static Border Card(Control content, Thickness padding) => new()
    {
        Child = content,
        Background = Brushes.White,
        Padding = padding,
        BorderThickness = new Thickness(1),
        BorderBrush = Line,
        CornerRadius = new CornerRadius(13)
    };

    public static Button ActionButton(string name, Action? action, string? icon = null, bool primary = false)
    {
        var color = primary ? Brushes.White : Blue;
        var button = new Button
        {
            MinHeight = 42,
            FontSize = 14,
            Padding = new Thickness(10, 5),
            CornerRadius = new CornerRadius(8),
            Foreground = color,
            BorderThickness = default,
            Background = primary ? Blue : Brushes.Transparent,
            FontWeight = FontWeight.SemiBold,
            HorizontalContentAlignment = HorizontalAlignment.Center,
            VerticalContentAlignment = VerticalAlignment.Center,
            Content = icon == null ? name : Row(7, Icon(icon, color), Label(name, 14, color, true))
        };
        if (primary) button.Classes.Add("accent");
        AutomationProperties.SetName(button, name);
        if (action != null) button.Click += (_, _) => action();
        return button;
    }

    public static string DateText(string value) => value.Length == 0 ? "未載明"
        : value.StartsWith("2910") ? "未定" : value.Replace('-', '/');

    public static Border Status(Posting job) => new()
    {
        Child = Label(job.IsOpen ? "報名中" : "歷史公告", 12, job.IsOpen ? Green : Muted, true),
        VerticalAlignment = VerticalAlignment.Center,
        HorizontalAlignment = HorizontalAlignment.Left,
        CornerRadius = new CornerRadius(6),
        Padding = new Thickness(9, 3),
        Background = job.IsOpen ? Mint : Paper
    };
}
