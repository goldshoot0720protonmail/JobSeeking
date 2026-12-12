using Avalonia;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;
using static JobSeeking.JobDesign;

namespace JobSeeking;

internal sealed partial class JobView
{
    private void ShowDetail(Posting job)
    {
        listOffset = scroll.Offset;
        detail = job;
        RenderHeader();
        scroll.Content = DetailPage(job);
        scroll.ScrollToHome();
    }

    private void ReturnToList()
    {
        detail = null;
        RenderHeader();
        RenderPage();
        scroll.Content = home;
        Restore(listOffset);
    }

    private Control DetailPage(Posting job)
    {
        var page = new StackPanel { Spacing = 12 };
        var title = new StackPanel { Spacing = 8 };
        title.Children.Add(Columns("Auto,*", 8, Status(job), Label(AgencyText(job), 14, Text)));
        title.Children.Add(Label(job.Text("title"), compact ? 22 : 27, Ink, true));
        if (job.Text("label") is { Length: > 0 } label)
            title.Children.Add(Label(label, 16, Text));
        int pad = compact ? 16 : 26;
        var body = new StackPanel { Spacing = 19 };
        var reserve = job.Text("reserve");
        var facts = new Grid { ColumnDefinitions = new ColumnDefinitions(compact ? "*,*" : "*,*,*,*"), RowSpacing = 13, ColumnSpacing = 12 };
        var values = new (string Name, string Value)[]
        {
            ("正取名額", job.Quota() is int n ? $"{n} 人" : "未載明"),
            ("候補名額", reserve.Length == 0 ? "未載明" : reserve + (job.Text("reserveLimit") == "True" ? " 人以內" : " 人")),
            ("公告起日", DateText(job.Text("start"))), ("收件截止", DateText(job.Text("end"))),
            ("工作地點", job.Text("area")), ("人員區分", job.Text("kind")), ("職系", job.Text("series")), ("職務列等", job.Text("grade"))
        };
        int index = 0;
        foreach (var (name, value) in values)
        {
            if (value.Length == 0) continue;
            var col = index % facts.ColumnDefinitions.Count;
            if (col == 0) facts.RowDefinitions.Add(new RowDefinition(GridLength.Auto));
            Place(facts, Fact(name, value, index == 0), col, facts.RowDefinitions.Count - 1);
            index++;
        }
        body.Children.Add(facts);
        body.Children.Add(new Border { Height = 1, Background = Line });

        foreach (var (name, key) in new[] {
            ("條件資格","qual"), ("工作項目","duties"), ("工作地址","addr"), ("錄取及聘用條件","terms"),
            ("報名與聯絡方式","contact"), ("聯絡信箱","email"), ("科別核對依據","unitReview"), ("公告補充","note")
        })
        {
            var value = job.Text(key);
            if (value.Length == 0) continue;
            var description = new SelectableTextBlock
            {
                Text = value,
                FontSize = 15,
                LineHeight = 26,
                Foreground = Text,
                TextWrapping = TextWrapping.Wrap
            };
            body.Children.Add(new StackPanel { Spacing = 6, Children = { Label(name, 17, Ink, true), description } });
        }
        var links = new WrapPanel { ItemSpacing = 8, LineSpacing = 6 };
        foreach (var (name, key) in new[] { ("查看原始公告", "url"), ("科別佐證來源", "unitSource"), ("人事行政總處公告", "official") })
            AddLink(links, name, job.Text(key));
        body.Children.Add(links);
        page.Children.Add(Card(new StackPanel
        {
            Children =
        {
            new Border { Padding = new Thickness(pad), Background = Sky, CornerRadius = new CornerRadius(12,12,0,0), Child = title },
            new Border { Padding = new Thickness(pad), Child = body }
        }
        }, default));
        if (job.Agency == Catalog.Bureau)
        {
            var timeline = new StackPanel { Spacing = 9 };
            AddSelection(timeline, job);
            page.Children.Add(Card(timeline, new Thickness(pad)));
        }
        var inset = Inset(page, 10, 35);
        inset.MaxWidth = 980;
        return inset;
    }

    private Button? Link(string title, string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != "https") return null;
        var link = ActionButton(title, null, ExternalIcon, title == "查看原始公告");
        link.Click += async (_, _) =>
        {
            if (TopLevel.GetTopLevel(link) is not { } top) return;
            try
            {
                if (await top.Launcher.LaunchUriAsync(uri)) return;
            }
            catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception or NotSupportedException)
            {
                // Some platforms throw when no browser is available.
            }
            if (TopLevel.GetTopLevel(link) == null) return;
            var fallback = new StackPanel { MaxWidth = 250, Spacing = 8 };
            fallback.Children.Add(Label("無法開啟瀏覽器，請複製網址。", 14));
            fallback.Children.Add(new SelectableTextBlock { Text = uri.AbsoluteUri, TextWrapping = TextWrapping.Wrap });
            new Flyout { Content = fallback }.ShowAt(link);
        };
        return link;
    }

    private void AddLink(Panel target, string title, string url)
    {
        if (Link(title, url) is { } link) target.Children.Add(link);
    }

    private void AddSelection(Panel target, Posting job)
    {
        target.Children.Add(Heading("徵才、面試與錄取"));
        target.Children.Add(Label($"徵才期間　{DateText(job.Text("start"))} 至 {DateText(job.Text("end"))}"));
        var interviews = LocalRoster.For(job, "interview");
        var results = LocalRoster.For(job, "result");
        string interviewTime = job.Selection("interviewAt");
        if (interviewTime.Length == 0) interviewTime = string.Join("、", interviews.Select(r => r.Value("interviewAt")).Where(t => t.Length > 0).Distinct());
        string resultDate = job.Selection("resultDate");
        if (resultDate.Length == 0) resultDate = string.Join("、", results.Select(r => r.Value("published")).Distinct().Order());
        target.Children.Add(Label("面試時間　" + (interviewTime.Length > 0 ? interviewTime : "尚未核對到面試時間")));
        target.Children.Add(Label("錄取公告日期　" + (resultDate.Length > 0 ? resultDate : "尚未核對到錄取公告")));
        AddLink(target, "衛生局全部徵才訊息", Notices);
        AddLink(target, "本職缺官方徵才公告", job.Selection("recruitUrl"));
        var pdf = job.Selection("recruitPdf");
        if (pdf.Length == 0 && job.Text("url").StartsWith("https://ws.tycg.gov.tw/")) pdf = job.Text("url");
        AddLink(target, "徵才簡章 PDF", pdf);
        foreach (var (title, key) in new[] { ("面試名單", "interview"), ("錄取名單", "result") })
        {
            target.Children.Add(Heading(title));
            var names = job.Selection(key + "Names");
            if (names.Length > 0) target.Children.Add(Label(names));
            var listPdf = job.Selection(key + "Pdf");
            var url = job.Selection(key + "Url");
            var local = key == "interview" ? interviews : results;
            foreach (var item in local)
            {
                var kind = item.Value("kind") == "official" ? "官方原檔" : "官網網頁另存";
                var button = ActionButton($"開啟本地{title} PDF（{kind}）", null);
                button.Click += async (_, _) =>
                {
                    if (TopLevel.GetTopLevel(this) is not { } top) return;
                    try { await item.OpenAsync(top); }
                    catch (Exception ex) { target.Children.Add(Label("無法開啟本地名單：" + ex.Message)); }
                };
                target.Children.Add(button);
            }
            if (!local.Any(r => r.Value("sourceUrl") == listPdf)) AddLink(target, title + " PDF（官方網站）", listPdf);
            var unavailable = job.Selection(key + "Unavailable");
            if (unavailable.Length == 0) AddLink(target, "查看官方" + title, url);
            else if (local.Length == 0) target.Children.Add(Label(unavailable));
            if (local.Length == 0 && listPdf.Length == 0 && url.Length == 0) target.Children.Add(Label("尚未核對到本次招考的" + title + "。"));
        }
    }
}
