import {bureau} from "./model.js";
const zone="Asia/Taipei";
const display=new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
export const syncTime=value=>display.format(new Date(value)).replaceAll("-","/");
export const interval=60*60*1000;
const backupUrl="https://jobseeking.goldshoot0720-179.workers.dev/feeds/backup.xml";

async function readFeed(url) {
    const response=await fetch(url,{cache:"no-cache",signal:AbortSignal.timeout?.(45000)});
    if(!response.ok) throw Error("來源無法讀取");
    const feed=parseFeed(await response.text());
    if(!feed.publishedAt && !import.meta.env?.DEV) throw Error("缺少同步時間");
    return feed;
}

export async function latestFeed(read=readFeed) {
    let primary;
    try {
        primary=await read("/feeds/official-jobs.xml");
        // Local development reads the original XML without a publication stamp.
        if(!primary.publishedAt || Date.now()-Date.parse(primary.publishedAt)<6*interval) return primary;
    } catch {
        // A missing or invalid primary snapshot can still be served from KV.
    }
    try {
        const backup=await read(backupUrl);
        if(!backup.publishedAt) throw Error("備援清單缺少同步時間");
        if(!primary || isNewerReport({asOf:backup.date,lastSyncedAt:backup.publishedAt},
            {asOf:primary.date,lastSyncedAt:primary.publishedAt})) return backup;
    } catch(error) {
        if(!primary) throw error;
    }
    return primary;
}
const divisions=/健康促進科|疾病管制科|食品管理暨檢驗科|醫事管理科|長期照護科|心理健康科|藥政管理暨稽查科|綜合企劃科|人事室|會計室|秘書室|政風室|新屋區衛生所/gu;

function dateFromROC(text){
    if(!/^\d{7}$/.test(text)) throw Error("來源日期格式異常");
    const date=String(Number(text.slice(0,3))+1911)+"-"+text.slice(3,5)+"-"+text.slice(5);
    if(new Date(date+"T00:00:00Z").toISOString().slice(0,10)!==date) throw Error("無效的來源日期");
    return date;
}
function workId(url){
    if(!url) return "";
    const address=new URL(url);
    if(address.protocol!=="https:" || address.hostname!=="web3.dgpa.gov.tw") return "";
    const id=address.searchParams.get("work_id");
    return /^\d+$/.test(id??"")?id:"";
}
function newDepartments(job){
    if(job.org!==bureau) return;
    const first=job.contact.normalize("NFKC").split(/\n\s*二[、.]/,1)[0];
    const posts=first.slice(0,35).includes("本次甄選")?[...first.matchAll(new RegExp("\\([一二三四五六七八九十]+\\)\\s*("+divisions.source+")","gu"))].map(m=>m[1]):[];
    const units=posts.length?posts:job.addr.normalize("NFKC").match(divisions)||[];
    const names=[...new Set(units)];
    if(names.length) return Object.fromEntries(names.map(n=>[n,names.length===1?job.quota:posts.length===job.quota?posts.filter(p=>p===n).length:null]));
}
export function periodStart(asOf,period){
    if(period==="all") return "2016-01-01";
    const months=period.endsWith("m")?parseInt(period,10):Number(period)*12;
    const [year,month,day]=asOf.split("-").map(Number);
    const end=new Date(Date.UTC(year,month-months,0));
    end.setUTCDate(Math.min(day,end.getUTCDate()));
    return end.toISOString().slice(0,10);
}
export function parseFeed(xml){
    const document=new DOMParser().parseFromString(xml,"application/xml");
    const root=document.documentElement;
    if(root.nodeName!=="ROOT") throw Error("來源未回傳職缺清單");
    const date=dateFromROC(root.querySelector("ANNOUNCE_DATE")?.textContent.trim()||"");
    const rows=[];
    const ids=new Set();
    for(const node of root.getElementsByTagName("ROW")){
        const fields=Object.fromEntries([...node.children].map(el=>[el.tagName,el.textContent.trim()]));
        const id=workId(fields.VIEW_URL);
        if(!id||ids.has(id)||!fields.ORG_NAME||!fields.TITLE) throw Error("來源職缺欄位異常");
        ids.add(id);
        rows.push({id:"g"+id,org:fields.ORG_NAME,title:fields.TITLE,start:dateFromROC(fields.DATE_FROM),end:dateFromROC(fields.DATE_TO),
            quota:/^\d+$/.test(fields.NUMBER_OF)?Number(fields.NUMBER_OF):null,reserve:fields.RESERVE_NUM||"",kind:fields.PERSON_KIND||"",
            series:fields.SYSNAM||"",grade:fields.RANK||"",area:(fields.WORK_PLACE_TYPE||"").split(",").map(a=>a.trim().replace(/^\d+-/,"")).filter(Boolean).join(" "),
            addr:fields.WORK_ADDRESS||"",qual:fields.WORK_QUALITY||"",duties:fields.WORK_ITEM||"",contact:fields.CONTACT_METHOD||"",
            email:fields.VITAE_EMAIL||"",url:fields.VIEW_URL,current:true});
    }
    if(!rows.length) throw Error("來源職缺清單為空");
    const publishedAt=root.getAttribute("syncedAt");
    if(publishedAt && (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(publishedAt) ||
        !Number.isFinite(Date.parse(publishedAt)) || new Date(publishedAt).toISOString()!==publishedAt))
        throw Error("無效的同步時間");
    return {date,rows,publishedAt};
}
// 資料日優先，同一天只接受更新的驗證時間。畫面和快取使用相同判斷。
export function isNewerReport(next,previous) {
    if(!next || !Number.isFinite(Date.parse(next.lastSyncedAt)) || !Number.isFinite(Date.parse(next.asOf))) return false;
    if(!previous || !Number.isFinite(Date.parse(previous.asOf))) return true;
    if(next.asOf!==previous.asOf) return next.asOf>previous.asOf;
    const last = Date.parse(previous.lastSyncedAt);
    return !Number.isFinite(last) || Date.parse(next.lastSyncedAt)>last;
}

export function mergeFeed(previous,feed,completedAt){
    if(feed.date<previous.report.asOf) throw Error("來源資料日期早於現有資料");
    if(!isNewerReport({asOf:feed.date,lastSyncedAt:completedAt},previous.report)) return previous;
    const starts=periodStart(feed.date,"1");
    const byWork=new Map();
    const jobs=new Map();
    for(const job of previous.jobs){
        const id=workId(job.official || job.url);
        if(id) byWork.set("g"+id,job);
        jobs.set(job.id,job.current?{...job,current:false}:job);
    }
    for(const row of feed.rows){
        const old=byWork.get(row.id) || jobs.get(row.id);
        if(row.start>feed.date || (row.start<starts && row.org!==bureau && !old)) continue;
        const job={...old,...row,id:old?.id??row.id,url:old?.url??row.url};
        if(old?.url && old.url!==row.url) job.official=row.url;
        if(old?.reserveLimit && old.reserve) job.reserve=old.reserve;
        if(old?.noteUrl && old.note?.includes("依簡章顯示收件截止日")) job.end=old.end;
        if(!old?.departments) job.departments=newDepartments(job);
        else if(old.quota!==row.quota && Object.keys(old.departments).length===1)
            job.departments={[Object.keys(old.departments)[0]]:row.quota};
        jobs.set(job.id,job);
    }
    const ranges=previous.report.ranges.map(([key,label,,hash])=>[key,label,periodStart(feed.date,key),hash]);
    return {jobs:[...jobs.values()],report:{...previous.report,asOf:feed.date,ranges,lastSyncedAt:completedAt}};
}

function openCache(){
    return new Promise((resolve,reject)=>{
        const request=indexedDB.open("jobseeking-official-feed",1);
        request.onupgradeneeded=()=>request.result.createObjectStore("snapshots");
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
    });
}
export async function savedSnapshot(){
    const db=await openCache();
    try{
        return await new Promise((resolve,reject)=>{
            const request=db.transaction("snapshots").objectStore("snapshots").get(__CATALOG_VERSION__);
            request.onsuccess=()=>resolve(request.result);
            request.onerror=()=>reject(request.error);
        });
    }finally{db.close();}
}
export async function saveSnapshot(snapshot){
    const db=await openCache();
    try{
        await new Promise((resolve,reject)=>{
            const tx=db.transaction("snapshots","readwrite");
            const store=tx.objectStore("snapshots");
            const request=store.get(__CATALOG_VERSION__);
            request.onsuccess=()=>{
                const last=request.result?.report;
                if(isNewerReport(snapshot.report,last)) store.put(snapshot,__CATALOG_VERSION__);
            };
            tx.oncomplete=resolve;
            tx.onabort=()=>reject(tx.error);
        });
    }finally{db.close();}
}
