import React, {useEffect, useMemo, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import {
    ArrowDownWideNarrow, ArrowUp, Bookmark, CalendarDays, ChevronDown,
    CircleHelp, CirclePlay, Download, Info, LayoutGrid, List, RefreshCw, RotateCcw, Search, SearchX, SlidersHorizontal
} from "lucide-react";
import {BureauNotices, JobDetail, JobList, Modal, Overview, Select, TextFilter} from "./components.jsx";
import {day,defaults,unknown} from "./model.js";
import {syncTime} from "./jobSync.js";
import {useBureau} from "./useBureau.js";
import {useHistory} from "./useHistory.js";
import {startJobData} from "./jobData.js";
import brand from "./brand.svg";
import "./style.css";

const Suggestions=React.memo(function Suggestions({id,values}){
    return <datalist id={id}>{values.map(value=><option value={value} key={value}/>)}</datalist>;
});

const pageSize=25;
const statLabels={all:"全部職缺",open:"報名中",past:"歷史公告"};
const sortOptions=[["deadline","收件截止：近到遠"],["quota","正取名額：多到少"]];
const savedKey="jobseeking-saved";

function readSaved(){
    try {
        const ids=JSON.parse(localStorage.getItem(savedKey));
        if(Array.isArray(ids)) return new Set(ids.filter(id=>typeof id==="string" && id));
    } catch { /* Browsers may restrict storage. */ }
    return new Set();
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

const tourChapters=[
    [0,"開場","以「資訊」為例，從專長開始找公部門工作。"],
    [6,"條件搜尋","選好機關和地點，在條件資格輸入「資訊」，再點「搜尋職缺」。"],
    [14,"公告篩選","切換到「報名中」，依收件截止日或正取名額排序。"],
    [22,"職缺詳情","開啟職缺，確認名額、資格、工作項目和報名方式，並查看原始公告。"],
    [30,"我的收藏","點書籤儲存職缺，之後用同一個瀏覽器開啟「我的收藏」回看。"],
    [38,"各科徵才紀錄","切換統計期間，再點科別的筆數，查看符合條件的公告。"],
    [46,"衛生局徵才訊息","輸入科別或職稱，切換公告類別，查詢面試或錄取資訊。"],
    [54,"片尾","掃描 QR Code 開啟職缺索引。職缺及報名資訊以徵才機關公告為準。"]
];

const tourFile="/media/tour.mp4";
// The Workers static route returns the whole file for Range requests, so Chrome cannot seek.
const tourStream=location.hostname==="jobseeking.goldshoot0720-179.workers.dev"
    ? "https://job-seeking-three-puce.vercel.app"+tourFile : tourFile;

function Tour({close}){
    const video=useRef(null);
    const [failed,setFailed]=useState(false);
    useEffect(()=>{
        const player=video.current;
        return ()=>player.pause();
    },[]);
    function jump(seconds){
        const player=video.current;
        player.currentTime=seconds;
        player.focus();
        player.scrollIntoView({block:"nearest"});
        player.play().catch(()=>{ /* The native play button remains available. */ });
    }
    return <Modal title="職缺索引｜60 秒導覽" close={close}>
        <video className="tour-player" ref={video} width="1280" height="720" controls playsInline
            aria-label="公部門職缺查詢操作示範" aria-details="tour-text"
            poster="/media/tour.jpg" preload="metadata" crossOrigin="anonymous" src={tourStream} onError={()=>setFailed(true)}>
            <track kind="captions" srcLang="zh-Hant" label="繁體中文" src="/media/tour.zh-Hant.vtt"/>
        </video>
        {failed && <p role="alert">無法播放影片，請查看下方文字導覽或下載影片。</p>}
        <div className="tour-info">
            <details id="tour-text" open={failed || undefined}>
                <summary>章節與文字導覽</summary>
                <p>影片以配樂和點擊聲搭配畫面示範，沒有旁白。</p>
                <ol>
                    {tourChapters.map(([seconds,label,description])=><li key={seconds}>
                        <button type="button" disabled={failed} onClick={()=>jump(seconds)}>
                            <span>0:{String(seconds).padStart(2,"0")}</span>{label}
                        </button>
                        <div>{description}</div>
                    </li>)}
                </ol>
            </details>
            <a href={tourFile} download="網頁宣傳影片60秒.mp4"><Download size={16}/>下載 MP4</a>
        </div>
    </Modal>;
}

function Intro({asOf,lastSyncedAt,syncStatus,retry}){
    const [tour,setTour]=useState(false);
    const synced=lastSyncedAt && syncTime(lastSyncedAt);
    const syncedToday=synced?.startsWith(day(asOf));
    return <div className="intro">
        <div className="shell">
            <div className="intro-heading">
                <h1>公部門職缺查詢</h1>
                {location.protocol!=="file:" && <button type="button" className="tour-trigger"
                    aria-haspopup="dialog" onClick={()=>setTour(true)}><CirclePlay size={19}/>60 秒導覽</button>}
            </div>
            {tour && <Tour close={()=>setTour(false)}/>}
            <div className="sync-period">
                <span><CalendarDays/>資料截至 <time dateTime={asOf}>{day(asOf)}</time></span>
                <span title="職缺最近同步成功（臺灣時間）">
                    <RefreshCw/>最近同步
                    {synced ? <time dateTime={lastSyncedAt} title={synced+"（臺灣時間）"}>{syncedToday?synced.slice(11):synced}</time> : "尚無同步紀錄"}
                </span>
            </div>
            <div className="sync-feedback">
                <span role="status">{retry && <>{syncStatus}<span className="sr-only">，顯示已保存的職缺。</span></>}</span>
                {retry ? <button type="button" onClick={retry} aria-label="重試同步職缺">重試</button> : syncStatus}
            </div>
        </div>
    </div>;
}

function Filters({catalog,filters:f,showUnits,areaOptions,unitOptions,change,clear,onSearch}){
    const {agencies,titles,periodOptions,periods}=catalog;
    const [expanded,setExpanded]=useState(false);
    function search(e){
        e.preventDefault();
        setExpanded(false);
        onSearch();
    }
    return <search className="filters" aria-label="篩選條件">
        <button type="button" className="filter-toggle" onClick={()=>setExpanded(!expanded)} aria-expanded={expanded} aria-controls="filters">
            <SlidersHorizontal size={19}/>篩選條件
            {!expanded && <span>{[f.title,periods[f.years],f.org,f.dept,f.area,f.q].filter(Boolean).join(" · ")}</span>}
            <ChevronDown size={18}/>
        </button>
        <form id="filters" action="#results" method="get" onSubmit={search}>
            <div className={"filter-fields"+(showUnits?" has-units":"")}>
                <TextFilter id="org" label="徵才機關" list="agencies" value={f.org} onChange={org=>change({org})} placeholder="輸入機關名稱"/>
                <Suggestions id="agencies" values={agencies}/>
                {showUnits && <Select id="dept" label="科別" value={f.dept} options={unitOptions} onChange={dept=>change({dept})}/>}
                <Select id="area" label="工作地點" value={f.area} options={areaOptions} onChange={area=>change({area})}/>
                <TextFilter id="title" label="職稱" list="titles" value={f.title} onChange={title=>change({title})} placeholder="輸入職稱"/>
                <Suggestions id="titles" values={titles}/>
                <TextFilter id="keyword" name="q" label="條件資格" list="qualificationOptions" value={f.q}
                    onChange={q=>change({q})} placeholder="輸入關鍵字" hint="keywordHint"/>
                <datalist id="qualificationOptions"><option value="資訊"/></datalist>
                <Select id="years" label="查詢期間" value={f.years} options={periodOptions} onChange={years=>change({years})}/>
            </div>
            <div className="filter-options">
                <label className="check">
                    <input name="scope" type="checkbox" value="work" checked={f.scope==="work"} onChange={e=>change({scope:e.target.checked?"work":""})}/>
                    資格關鍵字也查職稱與工作項目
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

function ArchiveStatus({retry,detail=false}){
    return <div className="shell empty">
        {retry?<><p role="alert">歷史職缺載入不完整，請重新載入後再查詢。</p>
            <button type="button" className="secondary" onClick={retry}>重新載入歷史職缺</button></>:
            <p role="status">正在載入歷史職缺…</p>}
        {detail && <a href="#list">返回職缺列表</a>}
    </div>;
}

function App({catalog:base,syncStatus,retry}){
    const [f,setFilters]=useState(base.readFilters);
    const [hash,setHash]=useState(location.hash);
    const [saved,setSaved]=useState(readSaved);
    const {catalog,loading,retryHistory}=useHistory(base,f,hash,saved);
    const {areas,asOf,byId,changeFilters,divisions,filterUrl,findResults,isBureau,lastSyncedAt,overviewHash,
        periods,readFilters,records}=catalog;
    const areaOptions=useMemo(()=>[["","全部地點"],...["桃園市",...areas.filter(x=>x!=="桃園市")].map(a=>[a,a])],[areas]);
    const [noticeFilters,setNoticeFilters]=useState({phase:"全部",query:"",page:1});
    const [sources,setSources]=useState(false);
    const [view,setView]=useState("list");
    const [bookmarkPage,setBookmarkPage]=useState(1);
    const removedAt=useRef(null);
    useEffect(()=>{
        function refreshSaved(e){if(e.key===savedKey || e.key===null) setSaved(readSaved());}
        window.addEventListener("storage",refreshSaved);
        return ()=>window.removeEventListener("storage",refreshSaved);
    },[]);
    const [temporary,setTemporary]=useState(false);
    const originLink=useRef(null);
    const heading=useRef(null);
    const previousJob=useRef("");
    const previousPage=useRef("list");
    const id=hash.startsWith("#job=")?hash.slice(5):"";
    const bulletin=useBureau(records);
    const job=bulletin.updatedJobs.get(id) || byId.get(id);
    const showUnits=isBureau(f.org);
    const overviewUrl=showUnits?overviewHash[f.years]:filterUrl({...defaults,q:f.q,years:f.years},overviewHash[f.years]).href;
    const savedPage=hash==="#saved";
    const section=hash==="#official-notices"?"notices":savedPage?"saved":Object.values(overviewHash).includes(hash)?"overview":"list";
    const {org,area,title,q,dept,years,status,sort,scope}=f;
    const {visible,statusCounts,unitCounts}=useMemo(
        ()=>findResults({org,area,title,q,dept,years,status,sort,scope}),
        [findResults,org,area,title,q,dept,years,status,sort,scope]
    );
    const bookmarks=useMemo(()=>Array.from(saved,key=>byId.get(key)).filter(Boolean),[saved,byId]);
    const list=savedPage?bookmarks:visible;
    function toggleSaved(id,index){
        const removing=saved.has(id);
        const next=removing?new Set(saved):new Set([id,...saved]);
        if(removing){
            next.delete(id);
            if(savedPage) removedAt.current=index;
        } else setBookmarkPage(1);
        setSaved(next);
        try {localStorage.setItem(savedKey,JSON.stringify([...next]));setTemporary(false);}
        catch {setTemporary(true);}
    }
    useEffect(()=>{
        // 刪除末頁最後一筆或其他分頁更新收藏時，將頁碼收回到有效範圍。
        setBookmarkPage(current=>Math.min(current,Math.max(1,Math.ceil(bookmarks.length/pageSize))));
        if(removedAt.current===null || !heading.current) return;
        const links=heading.current.querySelectorAll(".job-row");
        const next=links[Math.min(removedAt.current,links.length-1)];
        removedAt.current=null;
        (next || heading.current.querySelector(".empty a"))?.focus();
    },[bookmarks]);
    useEffect(()=>{
        const change=()=>{
            setHash(location.hash);setFilters(readFilters());
        };
        window.addEventListener("hashchange",change);window.addEventListener("popstate",change);
        return ()=>{window.removeEventListener("hashchange",change);window.removeEventListener("popstate",change);};
    },[readFilters]);
    function rememberJobLink(event){
        if(event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const link=event.target.closest('a[href^="#job="]');
        if(link) originLink.current={id:link.id,top:link.getBoundingClientRect().top};
    }
    function focusResults(){
        heading.current?.focus({preventScroll:true});
        heading.current?.scrollIntoView({block:"start"});
    }
    useEffect(()=>{
        document.title=(id?job?.title || "職缺詳情":savedPage?"我的收藏":section==="notices"?"衛生局徵才訊息":"公部門職缺查詢")+"｜職缺索引";
        const params=new URLSearchParams(location.search);
        const lastJob=previousJob.current;
        const previous=previousPage.current;
        const returning=lastJob && !id && (previous===section || (previous==="overview" && section==="list"));
        const origin=originLink.current;
        const link=returning && origin && document.getElementById(origin.id);
        previousJob.current=id;
        if(!id) previousPage.current=section;
        if(link && link.hash==="#job="+lastJob){
            // 瀏覽器處理完 #results 等錨點後，再還原使用者原本閱讀的位置。
            const frame=requestAnimationFrame(()=>{
                window.scrollBy(0,link.getBoundingClientRect().top-origin.top);
                link.focus({preventScroll:true});
            });
            return ()=>cancelAnimationFrame(frame);
        }
        if(id){
            const selection=params.get("section")==="selection" && document.getElementById("selection");
            if(selection) selection.scrollIntoView({block:"start"});
            else {
                window.scrollTo(0,0);
                document.querySelector("#detail .back")?.focus({preventScroll:true});
            }
        } else if(returning && savedPage){
            // 在詳情取消收藏後，原本的連結已經不存在。
            window.scrollTo(0,0);
            heading.current?.querySelector(".job-row, .empty a")?.focus({preventScroll:true});
        } else if(hash==="#results") focusResults();
        else if(savedPage || section==="notices" || (hash==="#list" && previous!=="list" && previous!=="overview")) window.scrollTo(0,0);
        if(section==="overview"){
            const filters=readFilters();
            if(isBureau(filters.org) && params.get("years")!==filters.years){
                try {history.replaceState(null,"",filterUrl(filters,hash));} catch { /* Offline readers may restrict query updates. */ }
            }
        }
        if(section==="overview" || (!hash && params.get("view")==="units")){
            document.getElementById("unitOverview")?.scrollIntoView({block:"start"});
        }
    },[hash,loading]);
    function apply(next,route="#list"){
        setFilters(next);setHash(route);
        try {history.replaceState(null,"",filterUrl(next,route));} catch { /* Standalone files can restrict changes to the query string. */ }
    }
    function change(values){
        apply(changeFilters(f,values));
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
        if(savedPage) setBookmarkPage(n);
        else change({p:n});
        focusResults();
    }
    const unitOptions=[["","全部科別"],...[...divisions,unknown].map(unit=>[
        unit,unit+"（"+(unitCounts.get(unit)||0)+" 筆）"
    ])];
    return <>
        <a className="skip" href="#content" onClick={e=>{e.preventDefault();document.getElementById("content").focus();}}>跳至主要內容</a>
        <SiteHeader page={id?previousPage.current:section} overviewUrl={overviewUrl} onSources={()=>setSources(true)} savedCount={saved.size}/>
        <main id="content" tabIndex={-1} onClick={rememberJobLink}>
            {temporary && <p className="shell note" role="status">瀏覽器未允許儲存，收藏只會保留到本頁關閉或重新整理。</p>}
            {section==="notices"?<BureauNotices jobs={records} {...bulletin} filters={noticeFilters} setFilters={setNoticeFilters}/>:
             id && loading?<ArchiveStatus retry={retryHistory} detail/>:
             id?<JobDetail job={job} filters={f} noticeStatus={bulletin.status}
                 saved={saved.has(id)} onSave={toggleSaved} from={previousPage.current}/>:<>
                {!savedPage && <Intro asOf={asOf} lastSyncedAt={lastSyncedAt} syncStatus={syncStatus} retry={retry}/>}
                <div className="shell">
                    {savedPage?<div className="saved-head"><h1>我的收藏</h1><p>已收藏 {saved.size} 筆職缺，僅儲存在此瀏覽器。</p></div>:
                        <Filters catalog={catalog} filters={f} showUnits={showUnits} areaOptions={areaOptions} unitOptions={unitOptions}
                            change={change} clear={clear} onSearch={()=>{apply({...f,p:1},"#results"); if(hash==="#results") requestAnimationFrame(focusResults);}}/>}
                    <section className="results" id="results" aria-labelledby="resultsTitle" ref={heading} tabIndex={-1}>
                        <h2 id="resultsTitle" className="sr-only">職缺列表</h2>
                        {loading?<ArchiveStatus retry={retryHistory}/>:<>
                        <div className="result-head">
                            {savedPage?<h2>收藏職缺</h2>:<>
                                <div className="tabs" role="group" aria-label="公告狀態">
                                    {Object.entries(statLabels).map(([s,t])=><button key={s} aria-pressed={s===f.status} onClick={()=>change({status:s})}>
                                        {t}<span>{statusCounts[s]}</span>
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
                        <span className="sr-only" role="status">共 {list.length} 筆職缺</span>
                        {!savedPage && showUnits && f.dept && <p className="results-context">{periods[f.years]} · {f.dept}{f.q && " · "+(f.scope==="work"?"關鍵字":"資格含")+"「"+f.q+"」"}</p>}
                        <JobList jobs={list} view={view} filters={f} saved={saved} savedPage={savedPage} onSave={toggleSaved}
                            page={savedPage?bookmarkPage:f.p} pageSize={pageSize} onPage={paginate}/>
                        {!list.length && <div className="empty">
                            {savedPage?<><Bookmark/><h3>還沒有收藏職缺</h3><p>點選職缺旁的書籤即可收藏。</p><a href="#list" className="primary">查詢職缺</a></>:
                                <><SearchX/><h3>沒有符合條件的職缺</h3>
                                    {title.trim() && (org.trim() || q.trim()) ?
                                        <><p>保留職稱、地點、查詢期間與公告狀態，放寬其他條件。</p>
                                            <button className="secondary" onClick={()=>change({org:"",q:"",scope:""})}>不限機關與資格</button></> :
                                        <><p>可試著縮短關鍵字或放寬篩選條件。</p><button className="secondary" onClick={clear}>還原預設篩選</button></>}
                                </>}
                        </div>}
                        </>}
                    </section>
                    {showUnits && !savedPage && <Overview catalog={catalog} years={f.years} query={f.q.trim()||defaults.q} setYears={selectPeriod}
                        onDrillDown={openDepartment} periodAnchor={f.years==="5"?undefined:overviewHash[f.years].slice(1)}/>}
                </div>
             </>}
        </main>
        <footer className="shell footer"><strong>職缺索引</strong><p>報名時間及資格請以徵才機關簡章為準。</p><button type="button" onClick={()=>{window.scrollTo(0,0);document.querySelector(".brand").focus({preventScroll:true});}}><ArrowUp size={16}/>回到頂端</button></footer>
        {sources && <Modal title="資料來源與範圍" close={()=>setSources(false)}>
            <p>資料截至 {day(asOf)}。線上版開啟時同步事求人當期職缺，頁面持續開啟時每小時檢查。衛生局徵才、面試與錄取公告另行同步，僅將能辨識職缺與梯次的公告連到詳情。</p>
            <p>查詢期間依公告起日計算，未載起日時採截止日。歷史職缺依公開來源收錄，可能有缺漏。事求人統計在 2023 年 8 月至 2025 年 1 月僅收錄有職系的正式職缺。</p>
            <p>職缺最近同步成功（臺灣時間） {lastSyncedAt?syncTime(lastSyncedAt):"尚無同步紀錄"}</p>
            <p>收件截止依距資料日的天數排序。同日截止時，優先顯示正取名額較多的職缺。選定科別後，跨科聯招顯示該科正取數。</p>
            <div className="source-links"><a href="https://dgpajobs.talllkai.com/historyjobs" target="_blank" rel="noreferrer">事求人開放資料版</a><a href="https://www.civilgroup.org/civilservant/dgpadairyreporter.php" target="_blank" rel="noreferrer">事求人統計</a><a href="https://www.publicjob.tw/orgs" target="_blank" rel="noreferrer">事求人徵才網</a><a href="https://data.gov.tw/dataset/7229" target="_blank" rel="noreferrer">人事行政總處開放資料</a><a href="https://dph.tycg.gov.tw/News.aspx?n=4221" target="_blank" rel="noreferrer">桃園市政府衛生局徵才公告</a></div>
        </Modal>}
    </>;
}
const root=createRoot(document.getElementById("root"));
async function start(){
    root.render(<main className="shell empty" role="status">正在載入職缺…</main>);
    try {
        await startJobData((catalog,status,retry)=>root.render(<App catalog={catalog} syncStatus={status} retry={retry}/>));
    } catch {
        root.render(<main className="shell empty">
            <h1>無法載入職缺</h1>
            <p role="alert">請確認網路連線後再試一次。</p>
            <button className="primary" onClick={start}>重新載入</button>
        </main>);
    }
}
void start();
