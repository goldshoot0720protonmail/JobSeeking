import React, {useEffect, useMemo, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import {
    ArrowDownWideNarrow, ArrowUp, Bookmark, CalendarDays, ChevronDown, ChevronLeft, ChevronRight,
    CircleHelp, Info, LayoutGrid, List, RefreshCw, RotateCcw, Search, SearchX, SlidersHorizontal
} from "lucide-react";
import {
    agencies, areas, asOf, bundledSnapshot, byId, day, defaults, divisions, filterUrl, findResults,
    isBureau, overviewHash, periodOptions, periods, readFilters, records, setCatalog, statusMatch, unknown
} from "./model.js";
import {BureauNotices, JobDetail, JobRow, Modal, Overview, Select, TextFilter} from "./components.jsx";
import {interval,mergeFeed,parseFeed,savedSnapshot,saveSnapshot,syncTime} from "./jobSync.js";
import brand from "./brand.svg";
import "./style.css";

const pageSize=25;
const statLabels={all:"全部職缺",open:"報名中",past:"歷史公告"};
const sortOptions=[["deadline","收件截止：近到遠"],["quota","正取名額：多到少"]];
const savedKey="jobseeking-saved";

function readSaved(){
    try {
        const ids=JSON.parse(localStorage.getItem(savedKey));
        if(Array.isArray(ids)) return ids.filter(id=>typeof id==="string");
    } catch { /* Browsers may restrict storage. */ }
    return [];
}

function SiteHeader({page,overviewUrl,onSources,savedCount}){
    return <header className="mast" id="top">
        <div className="shell mast-inner">
            <a className="brand" href="#list"><img src={brand} alt="" width="38" height="38"/>職缺索引</a>
            <nav className="main-nav" aria-label="主要導覽">
                <a href="#list" aria-current={page==="list"?"page":undefined}>職缺查詢</a>
                <a href={overviewUrl} aria-current={page==="overview"?"location":undefined}>各科徵才紀錄</a>
                <a href="#official-notices" aria-current={page==="notices"?"page":undefined}>衛生局徵才訊息</a>
            </nav>
            <div className="mast-tools">
                <a href="#saved" aria-current={page==="saved"?"page":undefined}>
                    <Bookmark size={18}/>我的收藏{savedCount>0&&<span className="saved-count">{savedCount}</span>}
                </a>
                <button type="button" onClick={onSources} aria-haspopup="dialog" aria-label="資料來源">
                    <Info size={18}/><span>資料來源</span>
                </button>
            </div>
        </div>
    </header>;
}

function Intro({lastSyncedAt,syncStatus}){
    const synced=lastSyncedAt && syncTime(lastSyncedAt);
    const syncedToday=synced?.startsWith(day(asOf));
    return <div className="intro">
        <div className="shell">
            <h1>公部門職缺查詢</h1>
            <div className="sync-period">
                <span><CalendarDays/>資料截至 <time dateTime={asOf}>{day(asOf)}</time></span>
                <span title="職缺最近同步成功（臺灣時間）">
                    <RefreshCw/>最近同步
                    {synced ? <time dateTime={lastSyncedAt} title={synced+"（臺灣時間）"}>{syncedToday?synced.slice(11):synced}</time> : "尚無同步紀錄"}
                </span>
            </div>
            {syncStatus && <small role="status">{syncStatus}</small>}
        </div>
    </div>;
}

function Filters({filters:f,showUnits,areaOptions,unitOptions,change,clear,onSearch}){
    const [expanded,setExpanded]=useState(false);
    function search(e){
        e.preventDefault();
        setExpanded(false);
        onSearch();
    }
    return <search className="filters" aria-label="篩選條件">
        <button type="button" className="filter-toggle" onClick={()=>setExpanded(!expanded)} aria-expanded={expanded} aria-controls="filters">
            <SlidersHorizontal size={19}/>篩選條件
            {!expanded && <span>{[f.org,f.dept,f.area,f.q,showUnits&&periods[f.years]].filter(Boolean).join(" · ")||"全部職缺"}</span>}
            <ChevronDown size={18}/>
        </button>
        <form id="filters" action="#results" method="get" onSubmit={search}>
            <div className={"filter-fields"+(showUnits?" has-units":"")}>
                <TextFilter id="org" label="徵才機關" list="agencies" value={f.org} onChange={org=>change({org})} placeholder="輸入機關名稱"/>
                <datalist id="agencies">{agencies.map(a=><option value={a} key={a}/>)}</datalist>
                {showUnits && <Select id="dept" label="科別" value={f.dept} options={unitOptions} onChange={dept=>change({dept})}/>}
                <Select id="area" label="工作地點" value={f.area} options={areaOptions} onChange={area=>change({area})}/>
                <TextFilter id="keyword" name="q" label="條件資格" list="qualificationOptions" value={f.q}
                    onChange={q=>change({q})} placeholder="輸入關鍵字" hint="keywordHint"/>
                <datalist id="qualificationOptions"><option value="資訊"/></datalist>
                {showUnits && <Select id="years" label="查詢期間" value={f.years} options={periodOptions} onChange={years=>change({years})}/>}
            </div>
            <div className="filter-options">
                <label className="check">
                    <input name="scope" type="checkbox" value="work" checked={f.scope==="work"} onChange={e=>change({scope:e.target.checked?"work":""})}/>
                    也搜尋職稱與工作項目
                </label>
                <span className="hint" id="keywordHint"><CircleHelp size={15}/>多個關鍵字以空格分隔，須全部符合</span>
                <button className="clear" type="button" onClick={clear} title="還原預設條件"><RotateCcw size={15}/>重設篩選</button>
            </div>
            <button className="primary" type="submit"><Search size={19}/>搜尋職缺</button>
        </form>
    </search>;
}

function ViewSwitch({view,setView}){
    return <div className="view-switch" role="group" aria-label="顯示方式">
        {[["list","清單檢視",List],["grid","格狀檢視",LayoutGrid]].map(([key,label,Icon])=>
            <button type="button" key={key} title={label} aria-label={label} aria-pressed={view===key} onClick={()=>setView(key)}><Icon size={19}/></button>
        )}
    </div>;
}

function App({snapshot,syncStatus}){
    const areaOptions=useMemo(()=>[["","全部地點"],...["桃園市",...areas.filter(x=>x!=="桃園市")].map(a=>[a,a])],[snapshot]);
    const [f,setFilters]=useState(readFilters);
    const [hash,setHash]=useState(location.hash);
    const [sources,setSources]=useState(false);
    const [view,setView]=useState("list");
    const [saved,setSaved]=useState(readSaved);
    useEffect(()=>{
        function refreshSaved(e){if(e.key===savedKey || e.key===null) setSaved(readSaved());}
        window.addEventListener("storage",refreshSaved);
        return ()=>window.removeEventListener("storage",refreshSaved);
    },[]);
    const [temporary,setTemporary]=useState(false);
    const scrollPosition=useRef(0);
    const heading=useRef(null);
    const previousJob=useRef("");
    const previousPage=useRef("list");
    const id=hash.startsWith("#job=")?hash.slice(5):"";
    const job=byId.get(id);
    const showUnits=isBureau(f.org);
    const overviewUrl=showUnits?overviewHash[f.years]:filterUrl({...defaults,q:f.q},overviewHash[defaults.years]).href;
    const savedPage=hash==="#saved";
    const section=hash==="#official-notices"?"notices":savedPage?"saved":Object.values(overviewHash).includes(hash)?"overview":"list";
    const {base,scoped,visible}=useMemo(()=>findResults(f),[f,snapshot]);
    const bookmarks=saved.map(key=>byId.get(key)).filter(Boolean);
    const pages=Math.max(1,Math.ceil(visible.length/pageSize));
    const page=Math.min(f.p,pages);
    const start=(page-1)*pageSize;
    const results=savedPage?bookmarks:visible.slice(start,start+pageSize);
    function toggleSaved(id){
        const next=saved.includes(id)?saved.filter(key=>key!==id):[id,...saved];
        setSaved(next);
        try {localStorage.setItem(savedKey,JSON.stringify(next));setTemporary(false);}
        catch {setTemporary(true);}
    }
    useEffect(()=>{
        const change=()=>{
            setHash(location.hash);setFilters(readFilters());
        };
        window.addEventListener("hashchange",change);window.addEventListener("popstate",change);
        return ()=>{window.removeEventListener("hashchange",change);window.removeEventListener("popstate",change);};
    },[]);
    useEffect(()=>{
        document.title=(id?job?.title || "職缺詳情":savedPage?"我的收藏":section==="notices"?"衛生局徵才訊息":"公部門職缺查詢")+"｜職缺索引";
        if(id && new URLSearchParams(location.search).get("section")==="selection" && document.getElementById("selection"))
            document.getElementById("selection").scrollIntoView({block:"start"});
        else if(previousJob.current && !id && previousPage.current===section){
            window.scrollTo(0,scrollPosition.current);
            document.querySelector('#rows a[href="#job='+CSS.escape(previousJob.current)+'"]')?.focus({preventScroll:true});
        }
        else if(id || savedPage || section==="notices" || (hash==="#list" && previousPage.current!=="list" && previousPage.current!=="overview")) window.scrollTo(0,0);
        if(!id) previousPage.current=section;
        previousJob.current=id;
    },[id,hash,section,savedPage]);
    function focusResults(){
        heading.current?.focus({preventScroll:true});
        heading.current?.scrollIntoView({block:"start"});
    }
    useEffect(()=>{
        if(hash==="#results") focusResults();
        const params=new URLSearchParams(location.search);
        if(Object.values(overviewHash).includes(hash)){
            const filters=readFilters();
            if(isBureau(filters.org) && params.get("years")!==filters.years){
                try {history.replaceState(null,"",filterUrl(filters,hash));} catch { /* Offline readers may restrict query updates. */ }
            }
        }
        if(Object.values(overviewHash).includes(hash) || (!hash && params.get("view")==="units")){
            document.getElementById("unitOverview")?.scrollIntoView({block:"start"});
        }
    },[hash]);
    function apply(next,route="#list"){
        setFilters(next);setHash(route);
        try {history.replaceState(null,"",filterUrl(next,route));} catch { /* Standalone files can restrict changes to the query string. */ }
    }
    function change(values){
        const next={...f,p:1,...values};
        if(!isBureau(next.org)){next.dept="";next.years="1";}
        apply(next);
    }
    function clear(){apply({...defaults});}
    function selectPeriod(years){
        apply({...f,years,p:1},overviewHash[years]);
    }
    function openDepartment(next){
        const route="#results";
        try {history.pushState(null,"",filterUrl(next,route));} catch { /* Filters still work in an offline copy. */ }
        setFilters(next);setHash(route);
        if(hash===route) focusResults();
    }
    function paginate(n){
        change({p:n});
        focusResults();
    }
    const available=base.filter(job=>statusMatch(job,f.status));
    const divisionCount=u=>available.filter(job=>u===unknown?!job.units.length:job.units.includes(u)).length;
    const unitOptions=[["","全部科別"],...[...divisions,unknown].map(u=>[u,u+"（"+divisionCount(u)+" 筆）"])];
    return <>
        <a className="skip" href="#content" onClick={e=>{e.preventDefault();document.getElementById("content").focus();}}>跳至主要內容</a>
        <SiteHeader page={section} overviewUrl={overviewUrl} onSources={()=>setSources(true)} savedCount={bookmarks.length}/>
        <main id="content" tabIndex={-1}>
            {temporary && <p className="shell note" role="status">瀏覽器未允許儲存，收藏只會保留到本頁關閉或重新整理。</p>}
            {section==="notices"?<BureauNotices jobs={records}/>:
             id?<JobDetail job={job} q={f.q} saved={saved.includes(id)} onSave={toggleSaved} fromSaved={previousPage.current==="saved"}/>:<>
                {!savedPage && <Intro lastSyncedAt={snapshot.report.lastSyncedAt} syncStatus={syncStatus}/>}
                <div className="shell">
                    {savedPage?<div className="saved-head"><h1>我的收藏</h1><p>已收藏 {bookmarks.length} 筆職缺，僅儲存在此瀏覽器。</p></div>:
                        <Filters filters={f} showUnits={showUnits} areaOptions={areaOptions} unitOptions={unitOptions}
                            change={change} clear={clear} onSearch={()=>{apply({...f,p:1},"#results"); if(hash==="#results") requestAnimationFrame(focusResults);}}/>}
                    <section className="results" id="results" aria-labelledby="resultsTitle" ref={heading} tabIndex={-1}>
                        <h2 id="resultsTitle" className="sr-only">職缺列表</h2>
                        <div className="result-head">
                            {savedPage?<h2>收藏職缺</h2>:<>
                                <div className="tabs" role="group" aria-label="公告狀態">
                                    {Object.entries(statLabels).map(([s,t])=><button key={s} aria-pressed={s===f.status} onClick={()=>change({status:s})}>
                                        {t}<span>{scoped.filter(job=>statusMatch(job,s)).length}</span>
                                    </button>)}
                                </div>
                                <div className="sort select-wrap">
                                    <ArrowDownWideNarrow size={18}/>
                                    <select aria-label="職缺排序" value={f.sort} onChange={e=>change({sort:e.target.value})}>
                                        {sortOptions.map(([v,t])=><option key={v} value={v}>{t}</option>)}
                                    </select>
                                    <ChevronDown size={16}/>
                                </div>
                            </>}
                            <ViewSwitch view={view} setView={setView}/>
                        </div>
                        <span className="sr-only" role="status">共 {savedPage?results.length:visible.length} 筆職缺</span>
                        {!savedPage && showUnits && f.dept && <p className="results-context">{periods[f.years]} · {f.dept}{f.q && " · "+(f.scope==="work"?"關鍵字":"資格含")+"「"+f.q+"」"}</p>}
                        <ul id="rows" role="list" className={"jobs "+view} aria-label="職缺結果" onClick={()=>{scrollPosition.current=window.scrollY;}}>
                            {results.map(job=><JobRow key={job.id} job={job} filters={savedPage?{...defaults,q:"",area:""}:f}
                                saved={saved.includes(job.id)} onSave={toggleSaved}/>)}
                        </ul>
                        {!savedPage && visible.length>0 && <nav className="pager" aria-label="職缺列表分頁">
                            <span>顯示 {start+1}–{Math.min(start+pageSize,visible.length)} 筆，共 {visible.length} 筆</span>
                            <div><button disabled={page<=1} onClick={()=>paginate(page-1)}><ChevronLeft/>上一頁</button>
                                <span>{page} / {pages}</span><button disabled={page>=pages} onClick={()=>paginate(page+1)}>下一頁<ChevronRight/></button>
                            </div>
                        </nav>}
                        {!results.length && <div className="empty">
                            {savedPage?<><Bookmark/><h3>還沒有收藏職缺</h3><p>點選職缺旁的書籤即可收藏。</p><a href="#list" className="primary">查詢職缺</a></>:
                                <><SearchX/><h3>沒有符合條件的職缺</h3><p>可試著縮短關鍵字或放寬篩選條件。</p><button className="secondary" onClick={clear}>還原預設篩選</button></>}
                        </div>}
                    </section>
                    {showUnits && !savedPage && <Overview years={f.years} query={f.q.trim()||defaults.q} setYears={selectPeriod}
                        onDrillDown={openDepartment} periodAnchor={f.years==="5"?undefined:overviewHash[f.years].slice(1)}/>}
                </div>
             </>}
        </main>
        <footer className="shell footer"><strong>職缺索引</strong><p>報名時間及資格請以徵才機關簡章為準。</p><button type="button" onClick={()=>{window.scrollTo(0,0);document.querySelector(".brand").focus({preventScroll:true});}}><ArrowUp size={16}/>回到頂端</button></footer>
        {sources && <Modal title="資料來源與範圍" close={()=>setSources(false)}>
            <p>資料截至 {day(asOf)}。線上版開啟時同步事求人當期職缺，頁面持續開啟時每小時檢查。衛生局的歷史公告、面試與錄取名單另外核對。</p>
            <p>職缺最近同步成功（臺灣時間） {snapshot.report.lastSyncedAt?syncTime(snapshot.report.lastSyncedAt):"尚無同步紀錄"}</p>
            <p>收件截止依距資料日的天數排序。同日截止時，優先顯示正取名額較多的職缺。選定科別後，跨科聯招顯示該科正取數。</p>
            <div className="source-links"><a href="https://dgpajobs.talllkai.com/job/" target="_blank" rel="noreferrer">事求人開放資料版</a><a href="https://data.gov.tw/dataset/7229" target="_blank" rel="noreferrer">人事行政總處開放資料</a><a href="https://dph.tycg.gov.tw/News.aspx?n=4221" target="_blank" rel="noreferrer">桃園市政府衛生局徵才公告</a></div>
        </Modal>}
    </>;
}
const root=createRoot(document.getElementById("root"));
let current=bundledSnapshot;
function show(status=""){root.render(<App snapshot={current} syncStatus={status}/>);}
function applySnapshot(data){setCatalog(data);current=data;show();}
const isWeb=/^https?:$/.test(location.protocol);
show(isWeb?"正在同步職缺…":"離線檔案");
if(isWeb){
    let busy=false,lastAttempt=0;
    async function synchronize(){
        if(busy || document.hidden) return;
        busy=true;
        lastAttempt=Date.now();
        try{
            const response=await fetch("/feeds/official-jobs.xml",{cache:"no-store",signal:AbortSignal.timeout(45000)});
            if(!response.ok) throw Error("來源無法讀取");
            const feed=parseFeed(await response.text());
            const syncedAt=feed.publishedAt || new Date().toISOString();
            if(feed.date===current.report.asOf && syncedAt<(current.report.lastSyncedAt||"")){show();return;}
            const snapshot=mergeFeed(current,feed,syncedAt);
            applySnapshot(snapshot);
            await saveSnapshot(snapshot).catch(()=>{});
        }catch{show("同步未完成，顯示已保存的職缺。");}
        finally{busy=false;}
    }
    async function startSync(){
        try{
            const cached=await savedSnapshot();
            if(cached?.report?.lastSyncedAt && cached.report.asOf>=current.report.asOf &&
                cached.report.lastSyncedAt>(current.report.lastSyncedAt||"")) applySnapshot(cached);
        }catch{ /* Private browsing can disable local storage. */ }
        await synchronize();
        function check(){if(Date.now()-lastAttempt>=interval) void synchronize();}
        setInterval(check,60000);
        document.addEventListener("visibilitychange",check);
        window.addEventListener("online",synchronize);
    }
    void startSync();
}
