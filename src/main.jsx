import React,{useEffect,useMemo,useRef,useState} from "react";
import {createRoot} from "react-dom/client";
import {agencies,areas,asOf,byId,defaults,divisions,day,filterUrl,findResults,isBureau,overviewHash,periodOptions,periods,readFilters,statusMatch,unknown} from "./model.js";
import {BureauNotices,JobDetail,JobRow,Modal,Overview,Select,TextFilter} from "./components.jsx";
import {records,bundledSnapshot,setCatalog} from "./model.js";
import {interval,mergeFeed,parseFeed,savedSnapshot,saveSnapshot,syncTime} from "./jobSync.js";
import "./style.css";

const pageSize=25;
const statLabels={all:"全部",open:"報名中",past:"歷史公告"};
const sortOptions=[["deadline","收件截止：近到遠"],["quota","正取名額：多到少"]];
function App({snapshot,syncStatus}){
    const areaOptions=useMemo(()=>[["","全部地點"],...["桃園市",...areas.filter(x=>x!=="桃園市")].map(a=>[a,a])],[snapshot]);
    const [f,setFilters]=useState(readFilters);
    const [hash,setHash]=useState(location.hash);
    const overview=f.years;
    const [sources,setSources]=useState(false);
    const scrollPosition=useRef(0);
    const heading=useRef(null);
    const previousJob=useRef("");
    const id=hash.startsWith("#job=")?hash.slice(5):"";
    const job=byId.get(id);
    const showUnits=isBureau(f.org);
    const {base,scoped,visible}=useMemo(()=>findResults(f),[f,snapshot]);
    const pages=Math.max(1,Math.ceil(visible.length/pageSize));
    const page=Math.min(f.p,pages);
    const start=(page-1)*pageSize;
    useEffect(()=>{
        const change=()=>{
            setHash(location.hash);setFilters(readFilters());
        };
        window.addEventListener("hashchange",change);window.addEventListener("popstate",change);
        return ()=>{window.removeEventListener("hashchange",change);window.removeEventListener("popstate",change);};
    },[]);
    useEffect(()=>{
        document.title=(id?job?.title || "職缺詳情":"公部門職缺查詢")+"｜職缺索引";
        if(id && new URLSearchParams(location.search).get("section")==="selection" && document.getElementById("selection"))
            document.getElementById("selection").scrollIntoView({block:"start"});
        else if(id||hash==="#official-notices")window.scrollTo(0,0);
        else if(previousJob.current) {
            window.scrollTo(0,scrollPosition.current);
            document.querySelector('#rows a[href="#job='+CSS.escape(previousJob.current)+'"]')?.focus({preventScroll:true});
        }
        previousJob.current=id;
    },[id,job,hash]);
    useEffect(()=>{
        if(hash==="#results"){
            heading.current?.focus({preventScroll:true});
            heading.current?.scrollIntoView({block:"start"});
        }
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
        if(hash===route){
            heading.current?.focus({preventScroll:true});
            heading.current?.scrollIntoView({block:"start"});
        }
    }
    function paginate(n){
        change({p:n});
        heading.current?.scrollIntoView({block:"start"});
    }
    const available=base.filter(job=>statusMatch(job,f.status));
    const divisionCount=u=>available.filter(job=>u===unknown?!job.units.length:job.units.includes(u)).length;
    const unitOptions=[["","全部科別（"+available.length+" 筆）"],...[...divisions,unknown].map(u=>[u,u+"（"+divisionCount(u)+" 筆）"])];
    return <>
        <a className="skip" href="#content">跳至主要內容</a>
        <header className="mast"><div className="shell mast-inner"><a className="brand" href="#list"><span className="logo" aria-hidden="true"><i/><i/><i/></span>職缺索引</a>
            <div className="mast-tools"><span className="edition">資料截至 <time>{day(asOf)}</time></span><a href="#official-notices">衛生局徵才訊息</a><button className="source-button" onClick={()=>setSources(true)}>資料來源</button></div>
        </div></header>
        <main id="content" className="shell">{hash==="#official-notices"?<BureauNotices jobs={records}/>:id?<JobDetail job={job} q={f.q}/>:<>
            <section className="intro"><div><h1>公部門職缺查詢</h1><p>依工作地點、徵才機關、科別與資格條件查找職缺。{showUnits && <a href={overviewHash[overview]}>跳至各科徵才紀錄</a>}</p></div>
            <div className="period sync-period"><span>資料截至</span><strong>{day(asOf)}</strong>
                <span>職缺最近同步成功（臺灣時間）</span>
                <strong>{snapshot.report.lastSyncedAt?<time dateTime={snapshot.report.lastSyncedAt}>{syncTime(snapshot.report.lastSyncedAt)}</time>:"尚無同步紀錄"}</strong>
                {syncStatus && <small role="status">{syncStatus}</small>}</div></section>
            <div className="layout"><aside className="filters" aria-label="篩選條件">
                <div className="filter-head"><h2>篩選條件</h2><span className="sliders" aria-hidden="true"><i/><i/><i/></span></div>
                <div className="filter-body"><TextFilter id="org" label="徵才機關" list="agencies" value={f.org} onChange={org=>change({org})} placeholder="輸入機關名稱"/>
                    <datalist id="agencies">{agencies.map(a=><option value={a} key={a}/>)}</datalist>
                    {showUnits && <Select id="dept" label="科別" value={f.dept} options={unitOptions} onChange={dept=>change({dept})}/>}
                    <Select id="area" label="工作地點" value={f.area} options={areaOptions} onChange={area=>change({area})}/>
                    <div><TextFilter id="keyword" label="條件資格" list="qualificationOptions" value={f.q} onChange={q=>change({q})} placeholder="資訊或自行輸入"/>
                    <datalist id="qualificationOptions"><option value="資訊"/></datalist>
                    <div className="hint">多個關鍵字用空格分隔，須全部符合。</div></div>
                    {showUnits && <Select id="years" label="查詢期間" value={f.years} options={periodOptions} onChange={years=>change({years})}/>}
                    <label className="check"><input type="checkbox" checked={f.scope==="work"} onChange={e=>change({scope:e.target.checked?"work":""})}/>也搜尋職稱與工作項目</label>
                    <div className="filter-bottom"><button className="clear" onClick={clear}>清除全部篩選</button></div>
                </div></aside>
                <section className="results" id="results" aria-labelledby="resultsTitle"><div className="result-head"><h2 id="resultsTitle" tabIndex={-1} ref={heading}>職缺列表 <span aria-live="polite">{visible.length} 筆</span></h2>
                    <div className="sort select-wrap"><select aria-label="職缺排序" value={f.sort} onChange={e=>change({sort:e.target.value})}>{sortOptions.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></div></div>
                    {showUnits && f.dept && <p className="results-context">{periods[f.years]} · {f.dept}{f.q && " · "+(f.scope==="work"?"關鍵字":"資格含")+"「"+f.q+"」"}</p>}
                    <div className="tabs" role="group" aria-label="公告狀態">{Object.entries(statLabels).map(([s,t])=><button key={s} aria-pressed={s===f.status} onClick={()=>change({status:s})}>{t} <span>{scoped.filter(job=>statusMatch(job,s)).length}</span></button>)}</div>
                    <div className="table-header"><span>職缺與資格</span>{sortOptions.map(([v])=><button key={v} aria-pressed={f.sort===v} onClick={()=>change({sort:v})}>{v==="deadline"?"收件截止":f.dept && f.dept!==unknown?"本科正取":"正取名額"}</button>)}</div>
                    <ul id="rows" aria-label="職缺結果" onClick={()=>{scrollPosition.current=window.scrollY;}}>{visible.slice(start,start+pageSize).map(job=><JobRow key={job.id} job={job} filters={f}/>)}</ul>
                    {visible.length>0 ? <nav className="pager" aria-label="職缺列表分頁"><span>顯示 {start+1}–{Math.min(start+pageSize,visible.length)} 筆，共 {visible.length} 筆</span>
                        <div><button disabled={page<=1} onClick={()=>paginate(page-1)}>上一頁</button><span>{page} / {pages}</span><button disabled={page>=pages} onClick={()=>paginate(page+1)}>下一頁</button></div></nav>
                        :<div className="empty"><h3>沒有符合條件的職缺</h3><button className="clear" onClick={clear}>還原預設篩選</button></div>}
                </section></div>
            {showUnits && <Overview years={overview} query={f.q.trim()||defaults.q} setYears={selectPeriod} onDrillDown={openDepartment} periodAnchor={overview==="5"?undefined:overviewHash[overview].slice(1)}/>}
        </>}</main>
        <footer className="shell footer"><span>職缺索引</span><p>報名時間及資格請以徵才機關簡章為準。</p></footer>
        {sources && <Modal title="資料來源與範圍" close={()=>setSources(false)}><p>資料截至 {day(asOf)}。線上版開啟時同步事求人當期職缺，頁面持續開啟時每小時檢查。衛生局的歷史公告、面試與錄取名單另外核對。</p>
            <p>收件截止依距資料日的天數排序。同日截止時，優先顯示正取名額較多的職缺。選定科別後，跨科聯招顯示該科正取數。</p>
            <div className="source-links"><a href="https://dgpajobs.talllkai.com/job/" target="_blank" rel="noreferrer">事求人開放資料版</a><a href="https://data.gov.tw/dataset/7229" target="_blank" rel="noreferrer">人事行政總處開放資料</a><a href="https://dph.tycg.gov.tw/News.aspx?n=4221" target="_blank" rel="noreferrer">桃園市政府衛生局徵才公告</a></div></Modal>}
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
