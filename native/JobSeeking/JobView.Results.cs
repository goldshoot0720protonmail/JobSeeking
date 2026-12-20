using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Controls.Documents;
using Avalonia.Layout;
using Avalonia.Media;
using static JobSeeking.JobDesign;

namespace JobSeeking;

internal sealed partial class JobView
{
    private void RenderPage()
    {
        ordered = showingSaved ? catalog.Bookmarks(saved)
            : status == 0 ? matches : matches.Where(job => job.IsOpen == (status == 1)).ToArray();
        if (showingSaved)
        {
            var missing = saved.Ids.Count - ordered.Length;
            savedSummary.Text = missing > 0
                ? $"有 {missing} 筆職缺暫時無法顯示，已在此裝置保留收藏。"
                : ordered.Length == 0 ? "收藏只會儲存在此裝置。" : "最新收藏排在最前面。收藏只會儲存在此裝置。";
        }
        page = Math.Clamp(page, 0, Math.Max(0, (ordered.Length - 1) / PageSize));
        RenderToolbar();
        results.Children.Clear();
        results.Spacing = 12;
        if (ordered.Length == 0)
        {
            var empty = new StackPanel { Spacing = 9, HorizontalAlignment = HorizontalAlignment.Center };
            empty.Children.Add(Icon(showingSaved ? BookmarkIcon : SearchIcon, Blue, 28));
            var message = showingSaved
                ? saved.Ids.Count == 0 ? "還沒有收藏職缺" : "暫時沒有可顯示的收藏"
                : "沒有符合條件的職缺";
            empty.Children.Add(Heading(message));
            if (showingSaved && saved.Ids.Count == 0)
                empty.Children.Add(Label("點選職缺右側的書籤即可收藏。", 14, Muted));
            var button = showingSaved ? ActionButton("返回職缺查詢", () => ShowSaved(false)) : ActionButton("還原預設篩選", Reset);
            button.HorizontalAlignment = HorizontalAlignment.Center;
            empty.Children.Add(button);
            results.Children.Add(Card(empty, new Thickness(15, 30)));
            return;
        }

        var columns = tiled && !tablet ? 2 : 1;
        var items = ordered.Skip(page * PageSize).Take(PageSize).ToArray();
        var cards = new Grid
        {
            RowSpacing = 12,
            ColumnSpacing = 14,
            ColumnDefinitions = new ColumnDefinitions(columns == 2 ? "*,*" : "*")
        };
        for (int i = 0; i < items.Length; i++)
        {
            if (i % columns == 0) cards.RowDefinitions.Add(new RowDefinition(GridLength.Auto));
            Place(cards, JobCard(items[i], tablet || columns == 2), i % columns, i / columns);
        }
        results.Children.Add(cards);
        if (ordered.Length <= PageSize) return;
        var prev = ActionButton("上一頁", () => MovePage(-1));
        var next = ActionButton("下一頁", () => MovePage(1));
        prev.IsEnabled = page > 0;
        next.IsEnabled = (page + 1) * PageSize < ordered.Length;
        var pager = Row(14, prev, Label($"{page + 1} / {(ordered.Length + PageSize - 1) / PageSize}", 14, Text), next);
        pager.HorizontalAlignment = HorizontalAlignment.Center;
        results.Children.Add(pager);
    }

    private void MovePage(int delta)
    {
        page += delta;
        RenderPage();
        JumpTo(toolbar);
    }

    private Border CountBadge(int count, bool selected) => new()
    {
        Padding = new Thickness(compact ? 4 : 7, 1),
        CornerRadius = new CornerRadius(10),
        Background = selected ? Brush.Parse("#DBE8FF") : Brush.Parse("#E6EBF3"),
        Child = Label(count.ToString(), 12, selected ? Blue : Muted, true)
    };

    private void RenderToolbar()
    {
        toolbar.Children.Clear();
        if (showingSaved)
            Place(toolbar, Heading($"收藏職缺（{ordered.Length}）"), 0);
        else
        {
            int active = matches.Count(job => job.IsOpen);
            int[] counts = [matches.Length, active, matches.Length - active];
            string[] names = ["全部職缺", "報名中", "歷史公告"];
            string[] shortNames = ["全部", "報名中", "歷史"];
            var tabs = new WrapPanel { ItemSpacing = compact ? 2 : 18, VerticalAlignment = VerticalAlignment.Center };
            for (int i = 0; i < names.Length; i++)
            {
                int tab = i;
                bool selected = status == i;
                string title = compact ? shortNames[i] : names[i];
                var button = ActionButton($"{names[i]}，{counts[i]} 筆", () =>
                {
                    status = tab;
                    page = 0;
                    RenderPage();
                });
                var count = CountBadge(counts[i], selected);
                button.Content = Row(compact ? 3 : 7, Label(title, compact ? 13 : 16, selected ? Blue : Muted, true), count);
                button.Padding = new Thickness(compact ? 3 : 5, 4);
                button.CornerRadius = default;
                button.BorderThickness = new Thickness(0, 0, 0, 3);
                button.BorderBrush = selected ? Blue : Brushes.Transparent;
                tabs.Children.Add(button);
            }
            Place(toolbar, tabs, 0);
            Place(toolbar, sort, 1);
        }
        if (!tablet)
        {
            var view = ActionButton(tiled ? "清單檢視" : "格狀檢視", () =>
            {
                tiled = !tiled;
                RenderPage();
            });
            view.Content = Icon(tiled ? ListIcon : GridIcon, Blue, 19);
            view.Background = Brushes.White;
            view.BorderThickness = new Thickness(1);
            view.BorderBrush = Line;
            view.MinHeight = 38;
            ToolTip.SetTip(view, AutomationProperties.GetName(view));
            Place(toolbar, view, 2);
        }
    }

    private Button SaveButton(Posting job)
    {
        var button = ActionButton("收藏職缺", null);
        button.Width = 42;
        void Update()
        {
            bool marked = saved.Contains(job);
            string action = marked ? "取消收藏" : "收藏";
            button.Content = Icon(BookmarkIcon, marked ? Blue : Muted, 20, marked);
            AutomationProperties.SetName(button, action + job.Text("title") + job.Text("label"));
            ToolTip.SetTip(button, action);
        }
        Update();
        button.Click += (_, _) =>
        {
            saved.Toggle(job);
            warning.IsVisible = saved.Temporary;
            Update();
            if (detail == null) UpdateSavedButton();
            if (showingSaved && detail == null) RenderPage();
        };
        return button;
    }

    private static string AgencyText(Posting job)
    {
        if (job.Agency != Catalog.Bureau) return job.Agency;
        return job.Agency + "  ·  " + (job.Departments.Length == 0 ? Catalog.Unknown : string.Join("、", job.Departments));
    }

    private Control JobCard(Posting job, bool stacked)
    {
        var dept = showingSaved ? "" : SelectedDepartment;
        bool health = job.Departments.Contains("健康促進科");
        string icon = health ? HeartIcon : job.Agency == Catalog.Bureau ? HospitalIcon : BuildingIcon;
        var tile = new Border
        {
            Width = compact ? 40 : 48,
            Height = compact ? 40 : 48,
            CornerRadius = new CornerRadius(11),
            VerticalAlignment = VerticalAlignment.Top,
            Background = health ? Brush.Parse("#E1F7F4") : Sky,
            Child = Icon(icon, health ? Brush.Parse("#0B958F") : Blue, compact ? 22 : 25)
        };
        var title = job.Text("title");
        var label = job.Text("label");
        var name = new StackPanel { Spacing = 3 };
        name.Children.Add(Label(title, compact ? 17 : 18, Ink, true));
        if (label.Length > 0 && !job.Departments.Contains(label)) name.Children.Add(Label(label, 14, Text, true));
        var heading = stacked ? Columns("Auto,*", 12, tile, name) : (Control)name;
        var info = new StackPanel { Spacing = 6 };
        info.Children.Add(heading);
        var org = new WrapPanel { ItemSpacing = 16, LineSpacing = 4 };
        org.Children.Add(Columns("Auto,*", 6, Icon(BuildingIcon, Muted, 15), Label(AgencyText(job), 13, Muted)));
        info.Children.Add(org);
        var address = job.Text("area");
        if (address.Length > 0)
        {
            var location = Label(address, 13, Muted);
            location.MaxWidth = compact ? 70 : 120;
            location.MaxLines = 1;
            location.TextTrimming = TextTrimming.CharacterEllipsis;
            org.Children.Add(Row(4, Icon(LocationIcon, Muted, 15), location));
        }
        info.Children.Add(Excerpt(job));

        string deadline = DateText(job.Text("end"));
        string quota = job.Quota(dept) is int n ? $"{n} 人" : "未載明";
        string quotaTitle = dept.Length > 0 && dept != Catalog.Unknown ? "本科正取" : "正取名額";
        Control content;
        if (stacked)
        {
            var line = new WrapPanel { ItemSpacing = 12, LineSpacing = 4 };
            line.Children.Add(Status(job));
            line.Children.Add(Row(5, Icon(CalendarIcon, Muted, 15), Label(deadline + " 截止", 13, Ink, true)));
            line.Children.Add(Row(4, Label(quotaTitle, 13, Muted), Label(quota, 14, Blue, true)));
            info.Children.Add(new Border
            {
                BorderBrush = Line,
                BorderThickness = new Thickness(0, 1, 0, 0),
                Margin = new Thickness(0, 5, 0, 0),
                Padding = new Thickness(0, 10, 0, 0),
                Child = line
            });
            heading.Margin = new Thickness(0, 0, 33, 6);
            content = info;
        }
        else
        {
            var date = Fact("收件截止", deadline);
            var amount = Fact(quotaTitle, quota, true);
            content = Columns("Auto,*,Auto,112,90", 16, tile, info, Status(job), date, amount);
        }

        var open = ActionButton($"{title} {label}，{AgencyText(job)}，{deadline} 截止，{quotaTitle} {quota}，查看詳情",
            () => ShowDetail(job));
        open.Content = content;
        open.Padding = stacked ? new Thickness(16) : new Thickness(20, 16, 54, 16);
        open.HorizontalContentAlignment = HorizontalAlignment.Stretch;
        open.HorizontalAlignment = HorizontalAlignment.Stretch;
        open.VerticalAlignment = VerticalAlignment.Stretch;
        open.CornerRadius = new CornerRadius(12);
        open.FontWeight = FontWeight.Normal;
        var save = SaveButton(job);
        save.HorizontalAlignment = HorizontalAlignment.Right;
        save.VerticalAlignment = stacked ? VerticalAlignment.Top : VerticalAlignment.Center;
        save.Margin = new Thickness(0, stacked ? 6 : 0, 8, 0);
        return Card(new Grid { Children = { open, save } }, default);
    }

    private Control Excerpt(Posting job)
    {
        var terms = Catalog.Terms(showingSaved ? "" : keyword.Text ?? "");
        bool duties = !job.Qualifies(terms);
        string value = duties ? job.Text("duties") : job.Text("qual");
        string text = string.Join(' ', value.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        var term = terms.Select(t => (Index: text.IndexOf(t, StringComparison.OrdinalIgnoreCase), Length: t.Length))
            .Where(hit => hit.Index >= 0).OrderBy(hit => hit.Index).FirstOrDefault();
        var excerpt = Label("", 13, Muted);
        excerpt.TextWrapping = TextWrapping.NoWrap;
        excerpt.TextTrimming = TextTrimming.CharacterEllipsis;
        if (term.Length == 0) excerpt.Text = text.Length > 0 ? text : "詳見公告";
        else
        {
            int start = Math.Max(0, term.Index - 10);
            int end = term.Index + term.Length;
            excerpt.Inlines!.Add(new Run((start == 0 ? "" : "…") + text[start..term.Index]));
            excerpt.Inlines.Add(new Run(text[term.Index..end]) { Background = Brush.Parse("#FFEFAC"), Foreground = Ink });
            excerpt.Inlines.Add(new Run(text[end..Math.Min(end + 85, text.Length)]));
        }
        return Columns("Auto,*", 8, Label(duties ? "職務" : "資格", 13, Text, true), excerpt);
    }

    private static Control Fact(string title, string value, bool accent = false)
    {
        var fact = new StackPanel { Spacing = 5, VerticalAlignment = VerticalAlignment.Center };
        fact.Children.Add(Label(title, 13, Muted));
        var number = Label(value, accent ? 18 : 15, accent ? Blue : Ink, true);
        number.LineHeight = 25;
        fact.Children.Add(number);
        return fact;
    }

    private void RenderOverview()
    {
        overview.Children.Clear();
        overview.IsVisible = !showingSaved && Bureau;
        if (!overview.IsVisible || period.SelectedItem is not Period selected) return;
        var query = string.IsNullOrWhiteSpace(keyword.Text) ? "資訊" : keyword.Text.Trim();
        var body = new StackPanel { Spacing = 9 };
        body.Children.Add(Columns("Auto,*", 9, Icon(ChartIcon, Blue, 20), Heading(selected.Label + "各科徵才紀錄")));
        body.Children.Add(Label($"{Catalog.Bureau}  ·  {DateText(selected.Start)} 至 {DateText(catalog.AsOf)}", 14, Muted));
        var periods = new WrapPanel { ItemSpacing = 6, LineSpacing = 6 };
        foreach (var item in catalog.Periods)
        {
            var button = ActionButton(item.Label, () =>
            {
                period.SelectedItem = item;
                JumpTo(overview);
            });
            button.Foreground = item == selected ? Blue : Text;
            button.Background = item == selected ? Sky : Brushes.White;
            button.BorderBrush = item == selected ? Blue : Line;
            button.BorderThickness = new Thickness(1);
            button.Padding = new Thickness(compact ? 7 : 11, 5);
            periods.Children.Add(button);
        }
        body.Children.Add(periods);
        body.Children.Add(Label($"點選筆數查看職缺。資格欄只計入符合「{query}」的公告。", 13, Muted));
        const string widths = "1.35*,*,*";
        var table = new StackPanel();
        table.Children.Add(new Border
        {
            Background = Paper,
            Padding = new Thickness(10, 10),
            Child = Columns(widths, 4, Label("科別", 13, Text, true), Center("符合資格"), Center("全部公告"))
        });
        foreach (var (unit, count, amount) in catalog.Summarize(selected, query))
        {
            var name = unit == "" ? "全局" : unit;
            var hit = ActionButton(count.ToString(), () => OpenCount(unit, query));
            var total = ActionButton(amount.ToString(), () => OpenCount(unit, ""));
            AutomationProperties.SetName(hit, $"{name}，資格含{query}，{count}筆");
            AutomationProperties.SetName(total, $"{name}，全部公告，{amount}筆");
            hit.HorizontalAlignment = total.HorizontalAlignment = HorizontalAlignment.Stretch;
            table.Children.Add(new Border
            {
                BorderBrush = Line,
                BorderThickness = new Thickness(0, 0, 0, 1),
                Padding = new Thickness(10, 1),
                Child = Columns(widths, 4, Label(name, 14, Ink, unit == ""), hit, total)
            });
        }
        body.Children.Add(table);
        overview.Children.Add(Card(body, new Thickness(compact ? 13 : 22)));

        static Control Center(string value)
        {
            var text = Label(value, 13, Text, true);
            text.TextAlignment = TextAlignment.Center;
            return text;
        }
    }

    private void OpenCount(string unit, string query)
    {
        editing = true;
        department.SelectedItem = unit == "" ? "全部科別" : unit;
        jobTitle.Text = "";
        keyword.Text = query;
        area.Text = "";
        work.IsChecked = false;
        status = 0;
        editing = false;
        SetExpanded(false);
        Change();
        JumpTo(toolbar);
    }
}
