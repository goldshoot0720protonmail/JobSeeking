using Avalonia;
using Avalonia.Automation;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;

namespace JobSeeking;

internal sealed class JobView : UserControl
{
    private const int PageSize = 25;
    private readonly Catalog catalog = Catalog.Shared;
    private readonly TextBox agency = new() { Text = Catalog.Bureau };
    private readonly TextBox area = new() { Text = "桃園市" };
    private readonly TextBox keyword = new() { Text = "資訊", PlaceholderText = "資訊或自行輸入" };
    private readonly ComboBox period = new(), department = new(), status = new(), sort = new();
    private readonly StackPanel form = new() { Spacing = 12 }, results = new() { Spacing = 8 }, overview = new() { Spacing = 8 };
    private readonly ScrollViewer scroll = new();
    private static readonly IBrush Green = Brush.Parse("#19513F");
    private static readonly IBrush Ink = Brush.Parse("#162D25");
    private int page;
    private bool editing;
    private Vector listOffset;
    private static TextBlock Label(string text, double size = 15) => new()
        { Text = text, FontSize = size, Foreground = Ink, TextWrapping = TextWrapping.Wrap };
    private static TextBlock Heading(string text) => new()
        { Text = text, FontSize = 21, FontWeight = FontWeight.SemiBold, Foreground = Green, TextWrapping = TextWrapping.Wrap };
    private static Button Button(string text, Action action, string? accessible = null)
    {
        var button = new Button { Content = text, MinHeight = 40 };
        if (accessible != null) AutomationProperties.SetName(button, accessible);
        button.Click += (_,_) => action();
        return button;
    }
    private static StackPanel Field(string name, Control input)
    {
        AutomationProperties.SetName(input, name);
        input.HorizontalAlignment = HorizontalAlignment.Stretch;
        return new StackPanel { Width = 200, Spacing = 3, Margin = new Thickness(0,0,10,8), Children = { Label(name,13),input } };
    }
    public JobView()
    {
        Background = Brush.Parse("#F6F8F5");
        var safe = new Border { Padding = new Thickness(16,18), Child = scroll };
        Content = safe;
        period.ItemsSource = catalog.Periods;
        department.ItemsSource = new[]{"全部科別"}.Concat(catalog.Units).Append(Catalog.Unknown).ToArray();
        status.ItemsSource = new[]{"全部公告","報名中","歷史公告"};
        sort.ItemsSource = new[]{"收件截止由近到遠","正取名額由多到少"};
        var fields = new WrapPanel();
        foreach (var field in new[]{Field("徵才機關",agency),Field("工作地點",area),Field("條件資格",keyword),Field("查詢期間",period),Field("科別",department),Field("公告狀態",status),Field("排序",sort)})
            fields.Children.Add(field);
        fields.SizeChanged += (_,e) =>
        {
            foreach(var field in fields.Children)
                field.Width=e.NewSize.Width<420?Math.Max(0,e.NewSize.Width-10):200;
        };
        form.Children.Add(Heading("公部門職缺查詢"));
        form.Children.Add(Label("資料截至 "+catalog.AsOf,13));
        form.Children.Add(fields);
        var actions = new WrapPanel();
        actions.Children.Add(Button("清除全部篩選",Reset));
        actions.Children.Add(Button("各科徵才紀錄",()=>overview.BringIntoView()));
        AddLink(actions,"衛生局徵才訊息","https://dph.tycg.gov.tw/News.aspx?n=4221&sms=10123&page=1&PageSize=20");
        form.Children.Add(actions);
        form.Children.Add(results);
        form.Children.Add(overview);
        foreach(var box in new[]{agency,area,keyword}) box.TextChanged += (_,_) => Change();
        foreach(var combo in new[]{period,department,status,sort}) combo.SelectionChanged += (_,_) => Change();
        scroll.Content = form;
        Reset();
    }
    private string SelectedDepartment => department.SelectedIndex<=0 ? "" : (string)department.SelectedItem!;
    private void Reset()
    {
        editing=true;
        agency.Text=Catalog.Bureau; area.Text="桃園市"; keyword.Text="資訊";
        period.SelectedItem=catalog.Periods.Single(p=>p.Key=="1m");
        department.SelectedIndex=0; status.SelectedIndex=0; sort.SelectedIndex=0;
        editing=false;
        Change();
    }
    private void Change()
    {
        if(editing)return;
        page=0;
        Refresh();
    }
    private void Refresh()
    {
        if(period.SelectedItem is not Period selected)return;
        var all=catalog.InPeriod(selected).ToArray();
        string org=Catalog.Normalize(agency.Text??"").Trim(), place=Catalog.Normalize(area.Text??"").Trim();
        string dept=SelectedDepartment;
        string[] terms=Catalog.Terms(keyword.Text??"");
        var matched=all.Where(j=>Catalog.Normalize(j.Agency).Contains(org) && Catalog.Normalize(j.Text("area")).Contains(place)
            && j.InDepartment(dept) && terms.All(j.Qualifications.Contains)
            && (status.SelectedIndex==0 || (status.SelectedIndex==1)==j.IsOpen(catalog.AsOf)));
        var ordered=matched.OrderBy(j=>sort.SelectedIndex==0?catalog.Distance(j):0)
            .ThenByDescending(j=>j.Quota(dept)).ThenByDescending(j=>j.Date,StringComparer.Ordinal).ThenBy(j=>j.Id,StringComparer.Ordinal).ToArray();
        results.Children.Clear();
        results.Children.Add(Heading($"職缺列表・{ordered.Length} 筆"));
        foreach(var job in ordered.Skip(page*PageSize).Take(PageSize))
        {
            var units=job.Departments.Length>0?string.Join("、",job.Departments):Catalog.Unknown;
            var body=new StackPanel { Spacing=3 };
            body.Children.Add(Label(job.Agency + (job.Agency==Catalog.Bureau?" · "+units:""),13));
            body.Children.Add(Heading(job.Text("title")));
            body.Children.Add(Label($"收件截止 {job.Text("end")}　正取 {job.Quota(dept)?.ToString()??"未載明"}　{(job.IsOpen(catalog.AsOf)?"報名中":"歷史公告")}",14));
            var row=Button("",()=>ShowDetail(job),job.Text("title")+"，查看詳情");
            row.Content=body; row.HorizontalAlignment=HorizontalAlignment.Stretch;
            row.HorizontalContentAlignment=HorizontalAlignment.Left; row.Background=Brushes.White;
            results.Children.Add(row);
        }
        if(ordered.Length==0) results.Children.Add(Label("沒有符合條件的職缺"));
        if(ordered.Length>PageSize)
        {
            var pager=new WrapPanel();
            var prev=Button("上一頁",()=>MovePage(-1));prev.IsEnabled=page>0;
            var next=Button("下一頁",()=>MovePage(1));next.IsEnabled=(page+1)*PageSize<ordered.Length;
            pager.Children.Add(prev);pager.Children.Add(Label($"　{page+1} / {(ordered.Length+PageSize-1)/PageSize}　"));pager.Children.Add(next);
            results.Children.Add(pager);
        }
        overview.Children.Clear();
        if(org!=Catalog.Normalize(Catalog.Bureau))return;
        var bureau=all.Where(j=>j.Agency==Catalog.Bureau).ToArray();
        var query=string.IsNullOrWhiteSpace(keyword.Text)?"資訊":keyword.Text.Trim();
        var reportTerms=Catalog.Terms(query);
        overview.Children.Add(Heading(selected.Label+"各科徵才紀錄"));
        overview.Children.Add(Label($"{Catalog.Bureau} · {selected.Start} 至 {catalog.AsOf}"));
        var durations=new WrapPanel();
        foreach(var duration in catalog.Periods){
            var btn=Button(duration.Label,()=>{period.SelectedItem=duration;overview.BringIntoView();});
            btn.IsEnabled=duration!=selected;durations.Children.Add(btn);
        }
        overview.Children.Add(durations);
        overview.Children.Add(Label($"左欄為資格含「{query}」的筆數，右欄為全部公告。"));
        foreach(var unit in new[]{""}.Concat(catalog.Units.Where(u=>u.EndsWith("科"))).Append(Catalog.Unknown))
        {
            var scoped=bureau.Where(j=>j.InDepartment(unit)).ToArray();
            var name=unit==""?"全局":unit;
            var line=new Grid { ColumnDefinitions=new ColumnDefinitions("*,70,70"),ColumnSpacing=5 };
            line.Children.Add(Label(name));
            var count=scoped.Count(j=>reportTerms.All(j.Qualifications.Contains));
            var hit=Button(count.ToString(),()=>OpenCount(unit,query),name+"，資格含"+query+"，"+count+"筆");
            var total=Button(scoped.Length.ToString(),()=>OpenCount(unit,""),name+"，全部公告，"+scoped.Length+"筆");
            Grid.SetColumn(hit,1);Grid.SetColumn(total,2);line.Children.Add(hit);line.Children.Add(total);
            overview.Children.Add(line);
        }
    }
    private void MovePage(int delta){page+=delta;Refresh();results.BringIntoView();}
    private void OpenCount(string unit,string query)
    {
        editing=true;
        department.SelectedItem=unit==""?"全部科別":unit;keyword.Text=query;area.Text="";status.SelectedIndex=0;
        editing=false;Change();results.BringIntoView();
    }
    private void ShowDetail(Posting job)
    {
        listOffset=scroll.Offset;
        var body=new StackPanel {Spacing=10};
        body.Children.Add(Button("返回職缺列表",()=>{scroll.Content=form;scroll.Offset=listOffset;}));
        body.Children.Add(Heading(job.Text("title")));
        body.Children.Add(Label(job.Agency+" · "+(job.Departments.Length==0?Catalog.Unknown:string.Join("、",job.Departments))));
        var reserve=job.Text("reserve");
        body.Children.Add(Label($"正取 {job.Quota()?.ToString()??"未載明"}　候補 {(reserve.Length==0?"未載明":reserve+(job.Text("reserveLimit")=="True"?" 人以內":" 人"))}"));
        body.Children.Add(Label($"公告 {job.Date}　截止 {job.Text("end")}"));
        foreach(var (name,key) in new[]{("工作地點","area"),("工作地址","addr"),("人員區分","kind"),("職系","series"),("職務列等","grade"),("科別核對依據","unitReview"),("條件資格","qual"),("工作項目","duties"),("錄取及聘用條件","terms"),("報名與聯絡方式","contact"),("聯絡信箱","email"),("公告補充","note")})
        {
            var value=job.Text(key);
            if(value.Length>0){body.Children.Add(Heading(name));body.Children.Add(Label(value));}
        }
        foreach(var (title,key) in new[]{("查看原始公告","url"),("科別佐證來源","unitSource"),("人事行政總處公告","official")})
        {
            AddLink(body,title,job.Text(key));
        }
        if(job.Agency==Catalog.Bureau) AddSelection(body,job);
        scroll.Content=body;scroll.Offset=default;
    }
    private void AddLink(Panel target,string title,string url)
    {
        if(!Uri.TryCreate(url,UriKind.Absolute,out var uri)||uri.Scheme!="https")return;
        var link=new Button {Content=title};
        link.Click+=async (_,_)=>{if(TopLevel.GetTopLevel(this) is {} top && !await top.Launcher.LaunchUriAsync(uri))target.Children.Add(Label(uri.AbsoluteUri));};
        target.Children.Add(link);
    }
    private void AddSelection(Panel target, Posting job)
    {
        target.Children.Add(Heading("徵才、面試與錄取"));
        target.Children.Add(Label("徵才期間　"+(job.Text("start") is { Length: >0 } start?start:"起日未載明")+" 至 "+(job.Text("end") is { Length: >0 } end?end:"截止日未載明")));
        var interviews=LocalRoster.For(job,"interview");
        var results=LocalRoster.For(job,"result");
        string interviewTime=job.Selection("interviewAt");
        if(interviewTime.Length==0) interviewTime=string.Join("、",interviews.Select(r=>r.Value("interviewAt")).Where(t=>t.Length>0).Distinct());
        string resultDate=job.Selection("resultDate");
        if(resultDate.Length==0) resultDate=string.Join("、",results.Select(r=>r.Value("published")).Distinct().Order());
        target.Children.Add(Label("面試時間　"+(interviewTime.Length>0?interviewTime:"尚未核對到面試時間")));
        target.Children.Add(Label("錄取公告日期　"+(resultDate.Length>0?resultDate:"尚未核對到錄取公告")));
        AddLink(target,"衛生局全部徵才訊息","https://dph.tycg.gov.tw/News.aspx?n=4221&sms=10123&page=1&PageSize=20");
        AddLink(target,"本職缺官方徵才公告",job.Selection("recruitUrl"));
        var pdf=job.Selection("recruitPdf");
        if(pdf.Length==0 && job.Text("url").StartsWith("https://ws.tycg.gov.tw/"))pdf=job.Text("url");
        AddLink(target,"徵才簡章 PDF",pdf);
        foreach(var (title,key) in new[]{("面試名單","interview"),("錄取名單","result")})
        {
            target.Children.Add(Heading(title));
            var names=job.Selection(key+"Names");
            if(names.Length>0)target.Children.Add(Label(names));
            var listPdf=job.Selection(key+"Pdf");
            var url=job.Selection(key+"Url");
            var local=key=="interview"?interviews:results;
            foreach(var item in local)
            {
                var kind=item.Value("kind")=="official"?"官方原檔":"官網網頁另存";
                var button=new Button { Content=$"開啟本地{title} PDF（{kind}）" };
                button.Click+=async (_,_)=>{
                    if(TopLevel.GetTopLevel(this) is not {} top) return;
                    try { await item.OpenAsync(top); }
                    catch(Exception ex) { target.Children.Add(Label("無法開啟本地名單："+ex.Message)); }
                };
                target.Children.Add(button);
            }
            if(!local.Any(r=>r.Value("sourceUrl")==listPdf)) AddLink(target,title+" PDF（官方網站）",listPdf);
            var unavailable=job.Selection(key+"Unavailable");
            if(unavailable.Length==0) AddLink(target,"查看官方"+title,url);
            else if(local.Length==0) target.Children.Add(Label(unavailable));
            if(local.Length==0 && listPdf.Length==0 && url.Length==0)target.Children.Add(Label("尚未核對到本次招考的"+title+"。"));
        }
    }
}
