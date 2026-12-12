import React, {useEffect,useMemo,useRef,useState} from "react";
import {
    ArrowLeft, Bookmark, Brain, Building2, CalendarDays, ChevronDown, ChartColumn, ClipboardList,
    ExternalLink, FileText, FlaskConical, HeartPulse, Hospital, Landmark, MapPin, Network,
    Pill, School, Search, ShieldPlus, Stethoscope, Users, X
} from "lucide-react";
import notices from "./bureau-notices.json";
import {jobRosters,noticeRosters,LocalRosterLink} from "./localRosters.jsx";
import {annualRecords,asOf,bureau,day,defaults,divisions,filterUrl,normalize,periodOptions,periods,quotaFor,starts,unknown,words} from "./model.js";

const fieldIcons={org:Building2,dept:Network,area:MapPin,keyword:FileText,years:CalendarDays};
export function Select({label,value,options,onChange,id}) {
    const Icon=fieldIcons[id];
    return <div className="filter-field">
        <label htmlFor={id}>{label}</label>
        <div className="select-wrap field-control">
            <Icon size={18}/>
            <select id={id} name={id} value={value} onChange={e=>onChange(e.target.value)}>
                {options.map(([key,text])=><option key={key} value={key}>{text}</option>)}
            </select>
            <ChevronDown size={16}/>
        </div>
    </div>;
}

export function TextFilter({id,name=id,label,value,onChange,list,placeholder,hint}) {
    const Icon=fieldIcons[id];
    return <div className="filter-field">
        <label htmlFor={id}>{label}</label>
        <div className="input-wrap field-control">
            <Icon size={18}/>
            <input id={id} name={name} value={value} list={list} placeholder={placeholder} aria-describedby={hint}
                onChange={e=>onChange(e.target.value)} enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}/>
            {value && <button className="erase" type="button" aria-label={"清除"+label}
                onClick={()=>{onChange("");document.getElementById(id).focus();}}><X size={16}/></button>}
        </div>
    </div>;
}

export function Modal({title,close,children}) {
    const ref=useRef(null);
    useEffect(()=>{const el=ref.current;el.showModal();return ()=>el.close();},[]);
    return <dialog ref={ref} aria-labelledby="dialog-title" onClose={close}>
        <div className="dialog-head"><h2 id="dialog-title">{title}</h2>
            <button type="button" onClick={()=>ref.current.close()} aria-label="關閉視窗"><X size={22}/></button>
        </div>{children}
    </dialog>;
}

export function Overview({years,query,setYears,onDrillDown,periodAnchor}) {
    const {summary,unassigned,unknownInfo,total,totalInfo}=useMemo(()=>{
        const records=annualRecords(years);
        const terms=words(query);
        const qualifies=job=>terms.every(term=>job.qualKey.includes(term));
        const summary=divisions.filter(unit=>unit.endsWith("科")).map(unit=>{
            const jobs=records.filter(job=>job.units.includes(unit));
            return {unit,all:jobs.length,info:jobs.filter(qualifies).length};
        }).sort((a,b)=>b.info-a.info || b.all-a.all);
        const missing=records.filter(job=>!job.units.length);
        return {summary,unassigned:missing.length,unknownInfo:missing.filter(qualifies).length,
            total:records.length,totalInfo:records.filter(qualifies).length};
    },[years,query,starts]);
    function link(unit,q,amount) {
        const f={...defaults,org:bureau,area:"",years,dept:unit,q};
        return <a href={filterUrl(f,"#results").href} aria-label={(unit||"全局")+"，"+(q?"資格含"+q:"全部公告")+"，"+amount+" 筆"}
            onClick={e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey){e.preventDefault();onDrillDown(f);}}}>{amount}</a>;
    }
    return <section className="unit-overview" id="unitOverview" aria-labelledby="unitOverviewTitle">
        <header className="overview-head" id={periodAnchor}><div><h2 id="unitOverviewTitle"><ChartColumn size={22}/>{periods[years]}各科徵才紀錄</h2>
            <p className="year-caption">{bureau} · {day(starts[years])} 至 {day(asOf)}</p>
            <p className="year-caption">全局 {link("","",total)} 筆公告，其中資格含「{query}」{link("",query,totalInfo)} 筆。</p></div>
            <div className="tabs overview-years" role="group" aria-label="統計期間">
                {periodOptions.map(([n,label])=><button key={n} aria-label={label+"各科徵才紀錄"} aria-pressed={years===n} onClick={()=>setYears(n)}>{label}</button>)}
            </div></header>
        <table className="unit-table"><caption className="sr-only">{bureau}{periods[years]}各科徵才紀錄</caption><thead><tr><th scope="col">科別</th><th scope="col">資格含「{query}」</th><th scope="col">全部公告</th></tr></thead>
        <tbody>{summary.map(({unit,info,all})=><tr key={unit}><th scope="row">{unit}</th>
            <td className="info-count">{link(unit,query,info)}</td><td>{link(unit,"",all)}</td></tr>)}</tbody></table>
        <div className="overview-foot"><p className="hint">點選筆數可查看職缺。</p>
            <p className="hint">科別未載明共 {link(unknown,"",unassigned)} 筆，資格含「{query}」{link(unknown,query,unknownInfo)} 筆。</p>
            <details><summary>統計範圍</summary><p className="hint">統計依公告起日，未載起日時採收件截止日。跨科聯招計入各參與科別，歷史來源僅涵蓋可查證的公告。<a href="https://dgpajobs.talllkai.com/historyjobs" target="_blank" rel="noreferrer">查詢原站歷史職缺（2016 年起）</a></p></details>
        </div>
    </section>;
}
export function Badge({job}) {
    const status=job.open?"報名中":job.end>=asOf?"未列當期":"已截止";
    return <span className={"badge"+(job.open?" open":"")}>{status}</span>;
}
// Keep search offsets aligned with the original announcement when NFKC expands
// a symbol (for example, an ellipsis becomes three full stops).
function displayKey(text) {
    const key=normalize(text);
    if(key.length===text.length) return key;
    return Array.from(text,char=>{
        const folded=normalize(char);
        return char.length===folded.length?folded:char;
    }).join("");
}
function Highlight({text="",terms}) {
    if(!terms.length || !text) return text;
    const key=displayKey(text);
    const parts=[];
    let cursor=0;
    while(cursor<text.length){
        const hits=terms.map(term=>[key.indexOf(term,cursor),term]).filter(([i])=>i>=0)
            .sort((a,b)=>a[0]-b[0] || b[1].length-a[1].length);
        if(!hits.length){parts.push(text.slice(cursor));break;}
        const [i,term]=hits[0];
        parts.push(text.slice(cursor,i),<mark key={i}>{text.slice(i,i+term.length)}</mark>);
        cursor=i+term.length;
    }
    return parts;
}
function Excerpt({job,filters}){
    const terms=words(filters.q);
    const useWork=filters.scope==="work" && terms.length>0 && !terms.some(t=>job.qualKey.includes(t));
    const text=(useWork?[job.title,job.label,job.duties].join(" "):job.qual || "").replace(/\s+/g," ");
    const key=displayKey(text);
    const positions=terms.map(t=>key.indexOf(t)).filter(i=>i>=0);
    const start=positions.length?Math.max(0,Math.min(...positions)-12):0;
    return <p className="snippet"><span>{useWork?"職務":"資格"}</span>{start>0?"…":""}
        <Highlight text={text.slice(start,start+125)||"詳見公告"} terms={terms}/>{text.length>start+125?"…":""}</p>;
}
const departments={
    "醫事管理科":[Hospital,"blue"], "健康促進科":[HeartPulse,"teal"], "心理健康科":[Brain,"violet"],
    "長期照護科":[Stethoscope,"rose"], "食品管理暨檢驗科":[FlaskConical,"violet"],
    "疾病管制科":[ShieldPlus,"blue"], "藥政管理暨稽查科":[Pill,"teal"], "綜合企劃科":[ClipboardList,"amber"]
};
function AgencyIcon({job,division}){
    const [Icon,tone]=departments[division] || (/學校|大學|高中|中學|小學/.test(job.org)?[School,"amber"]:
        /衛生|醫院/.test(job.org)?[Hospital,"blue"]:[Landmark,"blue"]);
    return <span className={"agency-icon "+tone}><Icon size={27}/></span>;
}

function SaveButton({job,saved,onSave}){
    const title=(saved?"取消收藏":"收藏")+"「"+job.title+"」"+(job.label||job.org);
    return <button type="button" className="bookmark" aria-pressed={saved} title={title} aria-label={title}
        onClick={()=>onSave(job.id)}><Bookmark size={21} fill={saved?"currentColor":"none"}/></button>;
}

export function JobRow({job,filters,saved,onSave}) {
    const units=job.units;
    const division=filters.dept || (units.length>2?units.slice(0,2).join("、")+" 等 "+units.length+" 科":units.join("、")) || unknown;
    const label=job.label && !units.includes(job.label)?job.label:"";
    const quota=quotaFor(job,filters.dept);
    const location=job.locations.length>1?(filters.area||job.locations[0])+"等地":job.area;
    const quotaLabel=filters.dept && filters.dept!==unknown?"本科正取":"正取名額";
    return <li>
        <a className="job-row" href={"#job="+job.id}>
            <AgencyIcon job={job} division={division}/>
            <div className="job-info">
                <div className="job-title">
                    <h3>{job.title}{label && <span className="job-label">{label}</span>}</h3>
                    <Badge job={job}/>
                </div>
                <div className="org-line">
                    <span><Building2/>{job.org}</span>
                    {job.org===bureau && <span className="unit-tag" title={units.join("、")}>{division}</span>}
                    {location && <span className="location" title={job.locations.join("、")}><MapPin/>{location}</span>}
                </div>
                <Excerpt job={job} filters={filters}/>
            </div>
            <div className="job-facts">
                <div className="deadline"><span><CalendarDays/>收件截止</span><strong>{day(job.end)}</strong></div>
                <div className="amount"><span><Users/>{quotaLabel}</span><strong>{quota??"—"}<small> 人</small></strong></div>
            </div>
        </a>
        <SaveButton job={job} saved={saved} onSave={onSave}/>
    </li>;
}
const bureauNotices="https://dph.tycg.gov.tw/News.aspx?n=4221&sms=10123&page=1&PageSize=20";
export function BureauNotices({jobs}) {
    const [phase,setPhase]=useState("全部"),[query,setQuery]=useState(""),[page,setPage]=useState(1);
    const linked=useMemo(()=>{
        const map=new Map();
        for(const j of jobs) {
            const localUrls=j.org===bureau?["interview","result"].flatMap(stage=>jobRosters(j,stage))
                .map(item=>"https://dph.tycg.gov.tw/News_Content.aspx?n=4221&s="+item.notice):[];
            for(const url of new Set([j.selection?.recruitUrl,j.selection?.interviewUrl,j.selection?.resultUrl,...localUrls].filter(Boolean))){
                if(!map.has(url))map.set(url,[]);
                map.get(url).push(j);
            }
        }
        return map;
    },[jobs]);
    const filtered=notices.filter(n=>(phase==="全部"||n.phase===phase)&&normalize(n.title+" "+n.publisher+" "+(n.files||[]).map(f=>f.name).join(" ")).includes(normalize(query.trim())));
    const pages=Math.max(1,Math.ceil(filtered.length/25));
    return <section className="official-directory shell"><a className="back" href="#list"><ArrowLeft size={17}/>返回職缺列表</a><h1>桃園市政府衛生局徵才訊息</h1>
        <p>已收錄 {notices.length} 則官方公告。可依職稱、科別或附件名稱查詢。 <a href={bureauNotices} target="_blank" rel="noreferrer">查看衛生局完整公告 <ExternalLink size={15}/></a></p>
        <search className="directory-filters">
            <div className="input-wrap field-control"><Search size={18}/><input aria-label="搜尋官方公告" type="search" name="notice" value={query} placeholder="搜尋科別、職稱或附件" onChange={e=>{setQuery(e.target.value);setPage(1);}}/></div>
            <div className="select-wrap"><select name="phase" aria-label="公告類別" value={phase} onChange={e=>{setPhase(e.target.value);setPage(1);}}>{["全部","徵才","面試","錄取","其他"].map(p=><option key={p}>{p}</option>)}</select><ChevronDown size={16}/></div>
        </search>
        <p role="status">{filtered.length} 則公告</p>
        <ul className="official-list" role="list">{filtered.slice((page-1)*25,page*25).map(n=><li key={n.id}>
            <small>{day(n.date)} · {n.phase} · 發布單位 {n.publisher}</small>
            {n.unavailable?<><strong>{n.title}</strong><p>{n.unavailable}</p></>:<a href={n.url} target="_blank" rel="noreferrer">{n.title}</a>}
            {noticeRosters(n.id).map(item=><LocalRosterLink key={item.file} item={item}/>)}
            {n.files?.filter(f=>!noticeRosters(n.id).some(item=>item.sourceUrl===f.url)).map(f=><a key={f.url} href={f.url} target="_blank" rel="noreferrer">{f.name}</a>)}
            {linked.get(n.url)?.map(j=><a key={j.id} href={"#job="+j.id}>職缺詳情 · {j.title}{j.label&&" · "+j.label}</a>)}
        </li>)}</ul>
        {pages>1&&<nav className="pager" aria-label="官方公告分頁"><button disabled={page===1} onClick={()=>{setPage(page-1);window.scrollTo(0,0);}}>上一頁</button><span>{page} / {pages}</span><button disabled={page===pages} onClick={()=>{setPage(page+1);window.scrollTo(0,0);}}>下一頁</button></nav>}
    </section>;
}
function BureauTimeline({job}) {
    const stage=job.selection || {};
    const rosters={interview:jobRosters(job,"interview"),result:jobRosters(job,"result")};
    const interviewAt=stage.interviewAt || rosters.interview.find(item=>item.interviewAt)?.interviewAt;
    const resultDate=stage.resultDate || [...new Set(rosters.result.map(item=>item.published).filter(Boolean))].sort().map(day).join("、");
    const link=(url,title)=><a href={url} target="_blank" rel="noreferrer">{title}</a>;
    function printRoster(element){
        element.classList.add("print-roster");
        document.body.classList.add("printing-roster");
        const finish=()=>{element.classList.remove("print-roster");document.body.classList.remove("printing-roster");};
        window.addEventListener("afterprint",finish,{once:true});
        window.print();
    }
    return <section className="detail-section selection" id="selection" aria-labelledby="selectionHeading">
        <h2 id="selectionHeading">徵才、面試與錄取</h2>
        <dl className="facts">
            <div><dt>徵才期間</dt><dd>{job.start?day(job.start):"起日未載明"} 至 {job.end?day(job.end):"截止日未載明"}</dd></div>
            <div><dt>面試時間</dt><dd>{interviewAt || "尚未核對到面試時間"}</dd></div>
            <div><dt>錄取公告日期</dt><dd>{resultDate || "尚未核對到錄取公告"}</dd></div>
        </dl>
        <div className="selection-links">{link(bureauNotices,"衛生局全部徵才訊息")}
            {stage.recruitUrl && link(stage.recruitUrl,"本職缺官方徵才公告")}
            {(stage.recruitPdf || job.url.startsWith("https://ws.tycg.gov.tw/") && job.url) && link(stage.recruitPdf || job.url,"徵才簡章 PDF")}
        </div>
        {[["面試名單","interview"],["錄取名單","result"]].map(([title,key])=>{
            const local=rosters[key];
            return <section key={key} className="roster">
            <h3>{title}</h3>
            {!local.length && stage[key+"Unavailable"] && <p>{stage[key+"Unavailable"]}</p>}
            {stage[key+"Names"] && <><p className="roster-print-title">{job.org} · {job.units.join("、")} · {job.title} · 收件截止 {day(job.end)}</p><p>{stage[key+"Names"]}</p></>}
            <div className="selection-links">{local.map(item=><LocalRosterLink key={item.file} item={item}/>)}
                {stage[key+"Pdf"] && !local.some(item=>item.sourceUrl===stage[key+"Pdf"]) && link(stage[key+"Pdf"],title+" PDF（官方網站）")}
                {stage[key+"Url"] && !stage[key+"Unavailable"] && link(stage[key+"Url"],"查看官方"+title)}
                {stage[key+"Unavailable"] && <a href="#official-notices">查看本機衛生局公告索引</a>}
                {stage[key+"Names"] && <button className="source-button" onClick={e=>printRoster(e.currentTarget.closest(".roster"))}>列印名單／另存 PDF</button>}
                {!local.length && !stage[key+"Pdf"] && !stage[key+"Url"] && <span>尚未核對到本次招考的{title}。</span>}
            </div>
        </section>})}
    </section>;
}
export function JobDetail({job,q,saved,onSave,fromSaved}) {
    if(!job)return <section className="shell" id="detail"><a className="back" href="#list"><ArrowLeft size={17}/>返回職缺列表</a><h1>找不到這筆職缺</h1></section>;
    const multi=job.units.length>1;
    const divisionsText=Object.entries(job.departments||{}).map(([u,n])=>multi && n!=null?u+"（正取 "+n+" 人）":u).join("、");
    const facts=[[multi?"全公告正取名額":"正取名額",job.quota==null?"未載明":job.quota+" 人"],["候補名額",job.reserve?job.reserve+(job.reserveLimit?" 人以內":" 人"):"未載明"],
        ["收件截止",day(job.end)],["科別",job.org===bureau?divisionsText||unknown:""],["有效期間起日",job.start?day(job.start):"自公告日起"],
        ["工作地點",job.area],["人員區分",job.kind],["職系",job.series],["職務列等",job.grade],["性別",job.gender]];
    const sections=[["條件資格",job.qual || "詳見原始公告。"],["工作項目",job.duties],["工作地址",job.addr],["錄取及聘用條件",job.terms],["報名與聯絡方式",job.contact],["聯絡信箱",job.email]];
    return <section className="shell" id="detail"><a className="back" href={fromSaved?"#saved":"#list"}><ArrowLeft size={17}/>{fromSaved?"返回我的收藏":"返回職缺列表"}</a>
        <article className="detail-card"><header className="detail-top">
        <SaveButton job={job} saved={saved} onSave={onSave}/>
        <div className="org-line"><Badge job={job}/>{job.org}</div><h1>{job.title}</h1>{job.label && <p>{job.label}</p>}</header>
        <div className="detail-body"><dl className="facts">{facts.filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {job.note && <p className="note">{job.note}{job.noteUrl && (job.noteUrl===job.selection?.interviewUrl?
            <button type="button" className="source-button" onClick={()=>document.getElementById("selection")?.scrollIntoView()}>查看面試資訊</button>:
            <a href={job.noteUrl} target="_blank" rel="noreferrer">面試公告</a>)}</p>}
        {job.unitReview && <section className="detail-section"><h2>科別核對依據</h2><p>{job.unitReview}</p>{job.unitSource && <a href={job.unitSource} target="_blank" rel="noreferrer">查看衛生局佐證資料</a>}</section>}
        {sections.filter(([,v])=>v).map(([k,v])=><section className="detail-section" key={k}><h2>{k}</h2><p><Highlight text={v} terms={k.startsWith("條件資格")?words(q):[]}/></p></section>)}
        <div className="detail-actions"><a className="primary" href={job.url} target="_blank" rel="noreferrer">查看原始公告<ExternalLink size={16}/></a>
        {job.official && job.official!==job.url && <a className="secondary" href={job.official} target="_blank" rel="noreferrer">人事行政總處公告</a>}</div>
        {job.org===bureau && <BureauTimeline job={job}/>}</div></article></section>;
}
