export const bureau = "桃園市政府衛生局";
export const unknown = "科別未載明";
export const defaults = {org:bureau, area:"桃園市", title:"", q:"資訊", dept:"", years:"1m", status:"all", sort:"deadline", scope:"", p:1};
export const normalize = value => (value || "").normalize("NFKC").toLowerCase().replaceAll("臺","台");
export const day = value => !value ? "未載明" : value.startsWith("2910") ? "未定" : value.replaceAll("-","/");
export const words = q => normalize(q).split(/[\s,，、]+/u).filter(Boolean);
export const quotaFor = (job,dept) => dept && dept!==unknown ? job.departments?.[dept] : job.quota;
const statusMatch = (job,status) => status==="all" || job.open===(status==="open");

const collator = new Intl.Collator("zh-Hant");
const bureauKey = normalize(bureau);
const matchesTerms = (job,terms,includeWork=false) =>
    terms.every(term=>job.qualKey.includes(term) || (includeWork && job.workKey.includes(term)));
const inDepartment = (job,dept) => !dept || (dept===unknown ? !job.units.length : job.units.includes(dept));
const inArea = (job,area) => !area || job.locations.includes(area) || (area==="跨縣市" && job.locations.length>1);
const inPeriod = (job,start,asOf) => job.date>=start && job.date<=asOf;

function indexJob(job,asOf,operatingDate) {
    return {
        ...job,
        units:Object.keys(job.departments || {}),
        locations:(job.area || "").split(/[\s,，、]+/u).filter(Boolean),
        date:job.start || job.end,
        expired:job.end<asOf,
        open:Boolean(job.current && job.start<=asOf && job.end>=asOf),
        distance:job.end && !job.end.startsWith("2910") ? Math.abs(Date.parse(job.end)-operatingDate) : Infinity,
        orgKey:normalize(job.org),
        titleKey:normalize(job.title),
        qualKey:normalize(job.qual),
        workKey:normalize([job.title,job.label,job.duties].join(" "))
    };
}

function orderBy({sort,dept}) {
    return (a,b)=>{
        if(sort==="deadline" && a.distance!==b.distance) return a.distance-b.distance;
        return (quotaFor(b,dept)??-1)-(quotaFor(a,dept)??-1) ||
            (b.start||"").localeCompare(a.start||"") || collator.compare(a.org,b.org) || a.id.localeCompare(b.id);
    };
}

export function createCatalog({jobs,report}) {
    const {asOf,ranges,lastSyncedAt} = report;
    const date = Date.parse(asOf);
    if(!jobs.length || !Number.isFinite(date) || !ranges.some(([key])=>key===defaults.years))
        throw Error("職缺資料不完整");
    const starts = Object.fromEntries(ranges.map(([value,,start])=>[value,start]));
    const periodOptions = ranges.map(([value,label])=>[value,label]);
    const periods = Object.fromEntries(periodOptions);
    const overviewHash = Object.fromEntries(ranges.map(([value,,,hash])=>[value,hash]));
    const records = jobs.map(job=>indexJob(job,asOf,date));
    const byId = new Map(records.map(job=>[job.id,job]));
    if(byId.size!==records.length || byId.has(undefined)) throw Error("職缺識別碼不完整");
    const names = values => [...new Set(values)].sort(collator.compare);
    const agencies = names(records.map(job=>job.org));
    const titles = names(records.map(job=>job.title).filter(Boolean));
    const divisions = names(records.flatMap(job=>job.units));
    const areas = names(records.flatMap(job=>job.locations));
    if(!areas.includes("跨縣市") && records.some(job=>job.locations.length>1)) areas.push("跨縣市");
    const bureauJobs = records.filter(job=>job.org===bureau);
    const otherAgencies = agencies.filter(name=>name!==bureau).map(normalize);

    function isBureau(input) {
        const org = normalize(input.trim());
        return org===bureauKey || Boolean(org) && bureauKey.includes(org) && !otherAgencies.some(name=>name.includes(org));
    }

    function changeFilters(current,values) {
        const next = {...current,p:1,...values};
        if(!isBureau(next.org)) next.dept="";
        return next;
    }

    function readFilters(url=location) {
        const params = new URLSearchParams(url.search);
        const values = {};
        for(const key of Object.keys(defaults)) if(params.has(key)) values[key]=params.get(key);
        const range = ranges.find(([,,,hash])=>hash===url.hash);
        if(range) values.years=range[0];
        const f = changeFilters(defaults,values);
        if(!Object.hasOwn(starts,f.years)) f.years=defaults.years;
        if(f.dept!==unknown && !divisions.includes(f.dept)) f.dept="";
        if(f.area!==defaults.area && !areas.includes(f.area) && f.area!=="跨縣市") f.area="";
        if(!["all","open","past"].includes(f.status)) f.status="all";
        if(f.sort!=="quota") f.sort="deadline";
        if(f.scope!=="work") f.scope="";
        f.p=Math.max(1,parseInt(f.p,10)||1);
        return f;
    }

    function filterUrl(filters,hash="#list",base=location.href) {
        const url = new URL(base);
        url.search="";
        for(const key of Object.keys(defaults)) {
            if(filters[key]!==defaults[key] || key==="years") url.searchParams.set(key,filters[key]);
        }
        url.hash=hash;
        return url;
    }

    function findResults(filters) {
        const {area,dept,years,scope,status} = filters;
        const org = normalize(filters.org.trim());
        const title = normalize(filters.title).trim();
        const terms = words(filters.q);
        const source = org===bureauKey ? bureauJobs : records;
        const visible = [];
        const statusCounts = {all:0,open:0,past:0};
        const unitCounts = new Map();
        const count = name=>unitCounts.set(name,(unitCounts.get(name)||0)+1);
        for(const job of source) {
            if(!inPeriod(job,starts[years],asOf) || !job.orgKey.includes(org) || !inArea(job,area) || !job.titleKey.includes(title)
                || !matchesTerms(job,terms,scope==="work")) continue;
            // 科別選單套用狀態，狀態頁籤套用科別。兩者都不應受自己目前的選項限制。
            const active = statusMatch(job,status);
            if(active) {
                count("");
                if(!job.units.length) count(unknown);
                for(const unit of job.units) count(unit);
            }
            if(!inDepartment(job,dept)) continue;
            statusCounts.all++;
            statusCounts[job.open?"open":"past"]++;
            if(active) visible.push(job);
        }
        visible.sort(orderBy(filters));
        return {visible,statusCounts,unitCounts};
    }

    function annualRecords(years) {
        return bureauJobs.filter(job=>inPeriod(job,starts[years],asOf));
    }

    function summarize(years,query) {
        const terms = words(query);
        const units = divisions.filter(name=>name.endsWith("科"));
        const counts = new Map(units.map(unit=>[unit,{unit,all:0,info:0}]));
        let unassigned=0, unknownInfo=0, totalInfo=0;
        const jobs = annualRecords(years);
        for(const job of jobs) {
            const hit = matchesTerms(job,terms);
            if(hit) totalInfo++;
            if(!job.units.length) {
                unassigned++;
                if(hit) unknownInfo++;
            }
            for(const unit of job.units) {
                const row = counts.get(unit);
                if(!row) continue;
                row.all++;
                if(hit) row.info++;
            }
        }
        const summary = [...counts.values()].sort((a,b)=>b.info-a.info || b.all-a.all);
        return {summary,unassigned,unknownInfo,total:jobs.length,totalInfo};
    }

    return {
        report,asOf,lastSyncedAt,starts,periodOptions,periods,overviewHash,
        agencies,titles,divisions,areas,records,byId,
        isBureau,changeFilters,readFilters,filterUrl,findResults,annualRecords,summarize
    };
}
