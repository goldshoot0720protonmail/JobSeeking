const origin="https://dph.tycg.gov.tw";
export const noticeUrl=id=>origin+"/News_Content.aspx?n=4221&s="+id;
const compact=text=>text.normalize("NFKC").replace(/\s+/g,"");
const stages={"徵才":"recruit","面試":"interview","錄取":"result"};

export function validDate(day){
    return /^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) &&
        new Date(day).toISOString().slice(0,10)===day;
}

export function interviewDay(title,published){
    const matches=[...compact(title).matchAll(/(?:面試(?:時間|日期)?[:於]?)?((?:\d{3,4}年)?\d{1,2}月\d{1,2}日|(?:\d{3,4}\/)?\d{1,2}\/\d{1,2})(?:辦理)?(?:面試)?/g)];
    if(matches.length!==1 || !matches[0][0].includes("面試")) return;
    const parts=matches[0][1].replace(/[年月]/g,"/").replace("日","").split("/").map(Number);
    const explicitYear=parts.length===3;
    let year=explicitYear?parts.shift():Number(published.slice(0,4));
    if(year<1000)year+=1911;
    const [month,day]=parts;
    const monthDiff=month-Number(published.slice(5,7));
    if(!explicitYear && Math.abs(monthDiff)>6)year-=Math.sign(monthDiff);
    const date=[year,String(month).padStart(2,"0"),String(day).padStart(2,"0")].join("-");
    if(validDate(date)) return date;
}

// Never infer interview time from the publication date, or a result from the advertised quota.
function matchesJob(job,notice,stage,selection,day){
    const linked=selection[stage+"Url"];
    if(linked)return linked===notice.url;
    const role=compact(job.title).replace(/\(約用人員(?:性質)?\)$/,"");
    const headline=compact(notice.title);
    const departments=Object.keys(job.departments||{});
    const department=departments.includes(notice.publisher) ||
        (notice.publisher==="人事室" && departments.some(unit=>headline.includes(unit)));
    const shortRole=role.replace(/^聘用/,"");
    if(!department || role.length<2 || !job.start || notice.date<job.start)return false;
    if(!headline.includes(role) && !(stage==="result" && shortRole.length>=4 &&
        headline.includes(notice.publisher+shortRole+"錄取名單")))return false;
    if(stage==="recruit")return notice.date===job.start;
    const expected=selection.interviewAt?.slice(0,10).replaceAll("/","-");
    if(stage==="result")return day && day===expected && day<=notice.date;
    if(expected)return day===expected && notice.date<=day;
    return day && job.end && job.end<=notice.date && notice.date<=day &&
        Date.parse(day)-Date.parse(job.end)<=31*86400000;
}

export function selectionUpdates(jobs,notices){
    const bureau=jobs.filter(job=>job.org==="桃園市政府衛生局");
    const updates=Object.create(null);
    // Resolve interview dates before matching results, regardless of the feed's sort order.
    for(const [phase,stage] of Object.entries(stages)){
        const candidates=new Map();
        for(const notice of notices){
            if(notice.phase!==phase)continue;
            const day=notice.interviewDate || interviewDay(notice.title,notice.date);
            const matches=bureau.filter(job=>matchesJob(job,notice,stage,
                {...job.selection,...updates[job.id]},day));
            if(matches.length!==1)continue;
            const job=matches[0];
            // Two announcements for the same job and stage require manual review.
            candidates.set(job,candidates.has(job)?null:{notice,day});
        }
        for(const [job,match] of candidates){
            if(!match)continue;
            const {notice,day}=match;
            const current={...job.selection,...updates[job.id]};
            const fields={[stage+"Url"]:notice.url};
            if(stage==="result"){
                fields.resultDate=notice.date.replaceAll("-","/");
                if(notice.vacant)fields.resultNames="正取：從缺";
            }else if(day && day>=notice.date)fields.interviewAt=day.replaceAll("-","/")+"（時刻待核對）";
            for(const [key,value] of Object.entries(fields)){
                if(!current[key])(updates[job.id]??={})[key]=value;
            }
        }
    }
    return updates;
}

export function mergeNotices(saved,incoming){
    if(!Array.isArray(incoming))throw Error("公告格式錯誤");
    const all=new Map(saved.map(n=>[n.id,n]));
    for(const n of incoming){
        if(typeof n.id!=="string" || !/^\d+$/.test(n.id) || n.url!==noticeUrl(n.id) ||
            typeof n.title!=="string" || !n.title || typeof n.publisher!=="string" || !n.publisher ||
            !validDate(n.date) || (n.modified!==undefined && !validDate(n.modified)) ||
            (n.interviewDate!==undefined && !validDate(n.interviewDate)) ||
            !(Object.hasOwn(stages,n.phase) || n.phase==="其他"))
            throw Error("衛生局公告欄位異常");
        const previous=all.get(n.id);
        if(previous && (previous.modified||previous.date)>(n.modified||n.date))continue;
        const item={id:n.id,title:n.title,date:n.date,phase:n.phase,publisher:n.publisher,url:n.url};
        if(n.modified)item.modified=n.modified;
        const same=previous?.title===n.title && previous.publisher===n.publisher && previous.phase===n.phase;
        const merged=same?{...previous,...item}:item;
        if(n.phase==="錄取" && typeof n.vacant==="boolean")merged.vacant=n.vacant;
        if(n.phase==="面試" && n.interviewDate)merged.interviewDate=n.interviewDate;
        all.set(n.id,merged);
    }
    return [...all.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
