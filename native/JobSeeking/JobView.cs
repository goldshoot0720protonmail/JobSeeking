using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Threading;
using static JobSeeking.JobDesign;

namespace JobSeeking;

internal sealed partial class JobView : UserControl
{
    private const int PageSize = 25;
    private const string Notices = "https://dph.tycg.gov.tw/News.aspx?n=4221&sms=10123&page=1&PageSize=20";
    private Catalog catalog;
    private readonly SavedJobs saved;
    private readonly TextBox agency = new() { PlaceholderText = "輸入機關名稱" };
    private readonly TextBox area = new() { PlaceholderText = "全部地點" };
    private readonly TextBox jobTitle = new() { PlaceholderText = "輸入職稱" };
    private readonly TextBox keyword = new() { PlaceholderText = "輸入關鍵字" };
    private readonly ComboBox period = new(), department = new(), sort = new();
    private readonly CheckBox work = new() { Content = "資格關鍵字也查職稱與工作項目", Foreground = Text, FontSize = 14 };
    private readonly ScrollViewer scroll = new() { HorizontalScrollBarVisibility = ScrollBarVisibility.Disabled };
    private readonly Border header = new() { Background = Brushes.White, BorderBrush = Line, BorderThickness = new Thickness(0, 0, 0, 1) };
    private readonly StackPanel home = new(), results = new(), overview = new();
    private readonly Grid fields = new() { ColumnSpacing = 12, RowSpacing = 10 };
    private readonly Grid toolbar = new() { ColumnDefinitions = new("*,Auto,Auto"), ColumnSpacing = 8 };
    private readonly TextBlock filterSummary = Label("", 13, Muted);
    private readonly StackPanel filterBody = new() { Spacing = 10 };
    private readonly TextBlock warning = Label("無法存取裝置儲存空間，這次的收藏只會保留到關閉 App。", 13, Text);
    private readonly Button filterToggle;
    private readonly Viewbox toggleArrow = Icon("M5 9 L12 16 L19 9", Muted, 16);
    private Button overviewButton = null!, savedButton = null!;
    private readonly Border hero = new() { Background = Brush.Parse("#E6F2FF") };
    private readonly Border filterCard;
    private readonly StackPanel listing = new() { Spacing = 13 };
    private readonly StackPanel savedTitle = new() { Spacing = 6 };
    private readonly TextBlock savedSummary = Label("", 14, Muted);
    private readonly Grid actions;
    private readonly TextBlock footer = Label("報名時間及資格請以徵才機關簡章為準。", 13, Muted);
    private readonly TextBlock hint = Label("多個關鍵字以空格分隔，須全部符合", 13, Muted);
    private readonly Control[] inputs;
    private bool editing, compact, tablet, expanded, tiled, showingSaved;
    private int status, page, searchPage, savedPage;
    private Vector listOffset, searchOffset;
    private Posting? detail;
    private Posting[] matches = [], ordered = [];
    private double Gutter => compact ? 14 : 28;
    private string SelectedDepartment => department.SelectedIndex <= 0 ? "" : (string)department.SelectedItem!;
    private bool Bureau => Catalog.Normalize(agency.Text ?? "").Trim() == Catalog.Normalize(Catalog.Bureau);

    public JobView() : this(new SavedJobs()) { }

    internal JobView(SavedJobs bookmarks, Catalog? data = null)
    {
        catalog = data ?? Catalog.Shared;
        saved = bookmarks;
        if (OperatingSystem.IsAndroid()) FontWeight = BodyWeight;
        Background = Paper;
        TopLevel.SetAutoSafeAreaPadding(this, true);
        var root = new Grid { RowDefinitions = new("Auto,Auto,*") };
        Place(root, header, 0);
        warning.Margin = new Thickness(16, 6);
        warning.IsVisible = saved.Temporary;
        Place(root, warning, 0, 1);
        Place(root, scroll, 0, 2);
        Content = root;

        period.ItemsSource = catalog.Periods;
        department.ItemsSource = new[] { "全部科別" }.Concat(catalog.Units).Append(Catalog.Unknown).ToArray();
        inputs = [
            Field("徵才機關", agency), Field("科別", department), Field("工作地點", area),
            Field("職稱", jobTitle), Field("條件資格", keyword), Field("查詢期間", period)
        ];
        StyleField(sort, "職缺排序");
        sort.FontSize = 14;
        sort.MinHeight = 38;
        filterSummary.TextWrapping = TextWrapping.NoWrap;
        filterSummary.TextTrimming = TextTrimming.CharacterEllipsis;
        filterToggle = ActionButton("篩選條件", () => SetExpanded(!expanded));
        filterToggle.HorizontalAlignment = HorizontalAlignment.Stretch;
        filterToggle.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        filterToggle.Padding = default;
        filterToggle.Content = Columns("Auto,*,Auto", 10,
            Row(7, Icon(FilterIcon, Blue), Label("篩選條件", 15, Ink, true)), filterSummary, toggleArrow);
        filterCard = Card(new StackPanel { Spacing = 10, Children = { filterToggle, filterBody } }, default);
        var reset = ActionButton("清除全部篩選", Reset, ResetIcon);
        reset.Padding = new Thickness(1, 4);
        var options = new WrapPanel
        {
            ItemSpacing = 17,
            LineSpacing = 4,
            VerticalAlignment = VerticalAlignment.Center,
            Children = { work, hint }
        };
        actions = Columns("*,Auto", 6, options, reset);
        savedTitle.Children.Add(Label("我的收藏", 26, Ink, true));
        savedTitle.Children.Add(savedSummary);
        listing.Children.Add(toolbar);
        listing.Children.Add(results);
        home.Children.Add(hero);
        foreach (var element in new Control[] { filterCard, savedTitle, listing, overview, footer })
        {
            element.MaxWidth = 1124;
            home.Children.Add(element);
        }
        savedTitle.IsVisible = false;
        scroll.Content = home;
        ConfigureLayout(1080);
        Reset();
        foreach (var box in new[] { agency, area, jobTitle, keyword }) box.TextChanging += (_, _) => Change();
        foreach (var combo in new[] { period, department, sort }) combo.SelectionChanged += (_, _) => Change();
        work.IsCheckedChanged += (_, _) => Change();
        SizeChanged += (_, e) =>
        {
            if (e.NewSize.Width <= 0 || (compact == (e.NewSize.Width < 680) && tablet == (e.NewSize.Width < 960))) return;
            var offset = scroll.Offset;
            ConfigureLayout(e.NewSize.Width);
            RenderPage();
            RenderOverview();
            if (detail != null) scroll.Content = DetailPage(detail);
            Restore(offset);
        };
        KeyDown += (_, e) =>
        {
            if (e.Key == Key.Escape && !e.Handled) e.Handled = Back();
        };
        AttachedToVisualTree += (_, _) =>
        {
            if (TopLevel.GetTopLevel(this) is { } top) top.BackRequested += OnBackRequested;
        };
        DetachedFromVisualTree += (_, e) =>
        {
            if (e.RootVisual is TopLevel top) top.BackRequested -= OnBackRequested;
        };
    }

    private void OnBackRequested(object? sender, RoutedEventArgs e) => e.Handled = Back();

    private bool Back()
    {
        if (detail != null) ReturnToList();
        else if (showingSaved) ShowSaved(false);
        else if (compact && expanded) SetExpanded(false);
        else return false;
        return true;
    }

    private static void StyleField(TemplatedControl input, string name)
    {
        AutomationProperties.SetName(input, name);
        input.HorizontalAlignment = HorizontalAlignment.Stretch;
        input.MinHeight = 44;
        input.Background = Brushes.White;
        input.Foreground = Ink;
        input.BorderBrush = Outline;
        input.BorderThickness = new Thickness(1);
        input.CornerRadius = new CornerRadius(8);
        input.FontSize = 15;
        if (OperatingSystem.IsAndroid()) input.FontWeight = BodyWeight;
        if (input is TextBox box) box.VerticalContentAlignment = VerticalAlignment.Center;
    }

    private static StackPanel Field(string name, TemplatedControl input)
    {
        StyleField(input, name);
        return new StackPanel { Spacing = 6, Children = { Label(name, 14, Text, true), input } };
    }

    private Border Inset(Control child, double top = 0, double bottom = 0) => new()
    {
        MaxWidth = 1180,
        Padding = new Thickness(Gutter, top, Gutter, bottom),
        Child = child
    };

    // The same controls survive resizing, so in-progress edits and selections stay intact.
    private void ConfigureLayout(double width)
    {
        compact = width < 680;
        tablet = width < 960;
        editing = true;
        int sortIndex = Math.Max(0, sort.SelectedIndex);
        sort.ItemsSource = compact ? new[] { "截止日", "名額" } : new[] { "收件截止：近到遠", "正取名額：多到少" };
        sort.SelectedIndex = sortIndex;
        sort.Width = compact ? 92 : 182;
        editing = false;

        fields.Children.Clear();
        filterBody.Children.Clear();
        fields.ColumnDefinitions = new ColumnDefinitions(compact ? "*,*" : tablet ? "*,*,*" : "1.65*,1.2*,1*,1.45*,1.03*,1.08*,120");
        fields.RowDefinitions = new RowDefinitions(compact ? "Auto,Auto,Auto,Auto" : tablet ? "Auto,Auto" : "Auto");
        if (compact)
        {
            Place(fields, inputs[0], 0, 0, 2);
            Place(fields, inputs[1], 0, 1);
            Place(fields, inputs[2], 1, 1);
            Place(fields, inputs[3], 0, 2, 2);
            Place(fields, inputs[4], 0, 3);
            Place(fields, inputs[5], 1, 3);
        }
        else
        {
            int columns = tablet ? 3 : inputs.Length;
            for (int i = 0; i < inputs.Length; ++i) Place(fields, inputs[i], i % columns, i / columns);
        }
        var search = ActionButton("搜尋職缺", () =>
        {
            SetExpanded(false);
            Change();
            JumpTo(toolbar);
        }, SearchIcon, true);
        search.MinHeight = 44;
        search.VerticalAlignment = VerticalAlignment.Bottom;
        search.HorizontalAlignment = HorizontalAlignment.Stretch;
        hint.IsVisible = !tablet;
        actions.RowDefinitions = new RowDefinitions("Auto,Auto");
        Grid.SetColumn(actions.Children[1], compact ? 0 : 1);
        Grid.SetRow(actions.Children[1], compact ? 1 : 0);
        actions.Children[1].HorizontalAlignment = compact ? HorizontalAlignment.Left : HorizontalAlignment.Right;
        filterBody.Children.Add(fields);
        filterBody.Children.Add(actions);
        if (tablet) filterBody.Children.Add(search);
        else Place(fields, search, inputs.Length);
        filterCard.Margin = new Thickness(Gutter, -1, Gutter, 0);
        savedTitle.Margin = new Thickness(Gutter, 22, Gutter, 0);
        listing.Margin = new Thickness(Gutter, 16);
        overview.Margin = new Thickness(Gutter, 4, Gutter, 20);
        footer.Margin = new Thickness(Gutter, 0, Gutter, 22);
        SetExpanded(expanded);
        RenderHero();
        RenderHeader();
    }

    private void SetExpanded(bool value)
    {
        expanded = value && compact;
        filterBody.IsVisible = !compact || expanded;
        filterToggle.IsVisible = compact;
        filterSummary.IsVisible = !expanded;
        toggleArrow.RenderTransform = new RotateTransform(expanded ? 180 : 0);
        filterCard.Padding = compact ? new Thickness(14, 6, 14, expanded ? 14 : 6) : new Thickness(21, 18, 21, 8);
    }

    private void RenderHero()
    {
        var art = new Grid
        {
            MaxWidth = 1520,
            Height = compact ? 110 : 136,
            Background = new ImageBrush(Skyline)
            {
                AlignmentX = compact ? AlignmentX.Right : AlignmentX.Center,
                AlignmentY = AlignmentY.Bottom,
                Stretch = Stretch.UniformToFill,
                SourceRect = new RelativeRect(0, 0, compact ? .805 : 1, 1, RelativeUnit.Relative)
            }
        };
        if (compact)
        {
            art.Children.Add(new Border
            {
                Background = new LinearGradientBrush
                {
                    StartPoint = new RelativePoint(0, 0, RelativeUnit.Absolute),
                    EndPoint = new RelativePoint(260, 0, RelativeUnit.Absolute),
                    GradientStops = { new GradientStop(Color.Parse("#E6F2FF"), .7),
                    new GradientStop(Color.Parse("#00E6F2FF"), 1) }
                }
            });
        }
        var title = new StackPanel { Spacing = 10, VerticalAlignment = VerticalAlignment.Center };
        title.Children.Add(Label("公部門職缺查詢", compact ? 24 : 33, Brush.Parse("#112F58"), true));
        var date = Row(7, Icon(CalendarIcon, Muted, 16), Label("資料截至  " + DateText(catalog.AsOf), 14, Text));
        title.Children.Add(date);
        var syncText = syncing ? "正在同步職缺…" : $"最近同步  {catalog.SyncTime}";
        var info = Label(syncText, 14, Text);
        ToolTip.SetTip(info, $"臺灣時間 {catalog.TaiwanTime:yyyy/MM/dd HH:mm:ss}");
        var sync = Row(7, Icon(ResetIcon, Muted, 16), info);
        if (compact) title.Children.Add(sync);
        else
        {
            sync.Margin = new Thickness(12, 0, 0, 0);
            date.Children.Add(sync);
        }
        art.Children.Add(Inset(title, 0, 7));
        if (syncWarning == null)
        {
            hero.Child = art;
            return;
        }
        var retry = ActionButton("重試", retrySync);
        AutomationProperties.SetName(retry, "重試同步職缺");
        retry.IsEnabled = !syncing;
        var statusLine = Columns("*,Auto", 6, Label(syncWarning, 14, Text), retry);
        var notice = new Border { Background = Brushes.White, Child = Inset(statusLine, 2, 2) };
        hero.Child = new StackPanel { Children = { art, notice } };
    }

    private void RenderHeader()
    {
        if (detail != null)
        {
            var back = ActionButton(showingSaved ? "返回我的收藏" : "返回職缺列表", ReturnToList, ArrowLeft);
            header.Child = Inset(Columns("*,Auto", 8, back, SaveButton(detail)), 6, 6);
            return;
        }
        var navigation = new Grid
        {
            ColumnDefinitions = new ColumnDefinitions(compact ? "*,Auto" : "Auto,*,Auto"),
            RowDefinitions = new RowDefinitions(compact ? "50,43" : "62"),
            ColumnSpacing = compact ? 0 : 28
        };
        var logo = Row(9, new Image { Source = Brand, Width = compact ? 31 : 35, Height = compact ? 31 : 35 },
            Label(App.DisplayName, compact ? 19 : 21, Ink, true));
        Place(navigation, logo, 0);
        var list = ActionButton("職缺查詢", () =>
        {
            if (showingSaved) ShowSaved(false);
            else scroll.ScrollToHome();
        });
        if (!showingSaved) list.BorderThickness = new Thickness(0, 0, 0, 3);
        list.BorderBrush = Blue;
        list.CornerRadius = default;
        var notices = Link("衛生局徵才訊息", Notices)!;
        notices.Content = Row(4, Label("衛生局徵才訊息", 14, Text, true), Icon(ExternalIcon, Muted, 14));
        overviewButton = ActionButton("各科徵才紀錄", () => JumpTo(overview));
        overviewButton.Foreground = Text;
        overviewButton.IsVisible = Bureau && !showingSaved;
        var links = Row(compact ? 8 : 15, list, overviewButton, notices);
        foreach (var item in links.Children.OfType<Button>())
        {
            item.Padding = new Thickness(compact ? 2 : 6, 4);
            item.Height = compact ? 43 : 62;
        }
        Place(navigation, links, compact ? 0 : 1, compact ? 1 : 0, compact ? 2 : 1);
        savedButton = ActionButton("我的收藏", () => ShowSaved(!showingSaved));
        UpdateSavedButton();
        savedButton.Padding = new Thickness(4);
        Place(navigation, savedButton, compact ? 1 : 2);
        header.Child = Inset(navigation);
    }

    private void UpdateSavedButton()
    {
        var count = saved.Ids.Count;
        var color = showingSaved ? Blue : Text;
        var content = Row(6, Icon(BookmarkIcon, color, 18, showingSaved), Label("我的收藏", 14, color, true));
        if (count > 0) content.Children.Add(CountBadge(count, true));
        savedButton.Content = content;
        AutomationProperties.SetName(savedButton, $"我的收藏，{count} 筆");
    }

    private void Reset()
    {
        editing = true;
        agency.Text = Catalog.Bureau;
        area.Text = "桃園市";
        jobTitle.Text = "";
        keyword.Text = "資訊";
        period.SelectedItem = catalog.Periods.Single(p => p.Key == "1m");
        department.SelectedIndex = sort.SelectedIndex = status = 0;
        work.IsChecked = false;
        editing = false;
        Change();
    }

    private void Change(bool resetPage = true)
    {
        if (editing || period.SelectedItem is not Period selected) return;
        if (resetPage) page = 0;
        department.IsEnabled = Bureau;
        if (!Bureau && department.SelectedIndex != 0)
        {
            department.SelectedIndex = 0;
            return;
        }
        overviewButton.IsVisible = Bureau && !showingSaved;
        filterSummary.Text = string.Join(" · ", new[] { jobTitle.Text, selected.Label, agency.Text, SelectedDepartment, area.Text, keyword.Text }
            .Where(s => !string.IsNullOrWhiteSpace(s)));
        matches = catalog.Search(selected, agency.Text ?? "", area.Text ?? "", SelectedDepartment, jobTitle.Text ?? "", keyword.Text ?? "",
            byQuota: sort.SelectedIndex == 1, includeWork: work.IsChecked == true);
        RenderPage();
        RenderOverview();
    }

    private void ShowSaved(bool value)
    {
        if (showingSaved == value) return;
        showingSaved = value;
        if (value)
        {
            searchOffset = scroll.Offset;
            searchPage = page;
            page = savedPage;
        }
        else
        {
            savedPage = page;
            page = searchPage;
        }
        savedTitle.IsVisible = value;
        hero.IsVisible = filterCard.IsVisible = !value;
        RenderHeader();
        RenderPage();
        RenderOverview();
        Restore(value ? default : searchOffset);
    }

    private void Restore(Vector offset) =>
        Dispatcher.UIThread.Post(() => scroll.Offset = offset, DispatcherPriority.Loaded);

    private void JumpTo(Control target)
    {
        Dispatcher.UIThread.Post(() =>
        {
            if (target.TranslatePoint(default, home) is { } point)
                scroll.Offset = new Vector(0, Math.Max(0, point.Y - 12));
        }, DispatcherPriority.Loaded);
    }
}
