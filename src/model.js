import jobs from "./jobs.json" with {type:"json"};
import report from "./report.json" with {type:"json"};

export const bureau = "桃園市政府衛生局";
export const bundledSnapshot={jobs,report};
export let {asOf,ranges}=report;
export const periodOptions=ranges.map(([value,label])=>[value,label]);
export const periods=Object.fromEntries(periodOptions);
export let starts=Object.fromEntries(ranges.map(([value,,start])=>[value,start]));
export const overviewHash=Object.fromEntries(ranges.map(([value,,,hash])=>[value,hash]));
export const unknown = "科別未載明";
export const defaults = {org:bureau, area:"桃園市", q:"資訊", dept:"", years:"1m", status:"all", sort:"deadline", scope:"", p:1};
export const normalize = value => (value || "").normalize("NFKC").toLowerCase().replaceAll("臺","台");
export const day = value => !value ? "未載明" : value.startsWith("2910") ? "未定" : value.replaceAll("-","/");
const names = values => [...new Set(values)].sort((a,b)=>a.localeCompare(b,"zh-Hant"));
export let agencies,divisions,records,areas,byId;
export function setCatalog(snapshot){
    ({asOf,ranges}=snapshot.report);
    starts=Object.fromEntries(ranges.map(([value,,start])=>[value,start]));
    agencies=names(snapshot.jobs.map(job=>job.org));
    divisions=names(snapshot.jobs.flatMap(job=>Object.keys(job.departments || {})));
    const operatingDate=Date.parse(asOf);
    records=snapshot.jobs.map(job=>{
        const units=Object.keys(job.departments || {});
        const locations=(job.area || "").split(/[\s,，、]+/u).filter(Boolean);
        return {...job, units, locations, date:job.start || job.end,
            open:Boolean(job.current && job.start<=asOf && job.end>=asOf),
            distance:job.end && !job.end.startsWith("2910") ? Math.abs(Date.parse(job.end)-operatingDate) : Infinity,
            orgKey:normalize(job.org), qualKey:normalize(job.qual), workKey:normalize([job.title,job.label,job.duties].join(" "))};
    });
    areas=names(records.flatMap(job=>job.locations));
    byId=new Map(records.map(job=>[job.id,job]));
}
setCatalog(bundledSnapshot);
export const words=q=>normalize(q).trim().split(/[\s,，、]+/u).filter(Boolean);
export function isBureau(input) {
    const org=normalize(input.trim());
    return Boolean(org) && normalize(bureau).includes(org) && !agencies.some(name=>name!==bureau && normalize(name).includes(org));
}
export function readFilters() {
    const params=new URLSearchParams(location.search);
    const f={...defaults};
    for(const key of Object.keys(f)) if(params.has(key)) f[key]=params.get(key);
    f.years=isBureau(f.org) ? (Object.hasOwn(starts,f.years)?f.years:defaults.years) : "1";
    if(isBureau(f.org)){
        const report=ranges.find(([,,,hash])=>hash===location.hash);
        if(report)f.years=report[0];
    }
    f.status=["all","open","past"].includes(f.status)?f.status:"all";
    f.sort=f.sort==="quota"?"quota":"deadline";
    f.p=Math.max(1,parseInt(f.p,10)||1);
    return f;
}
export function filterUrl(filters,hash="#list") {
    const url=new URL(location.href);
    url.search="";
    for(const key of Object.keys(defaults)) {
        if(filters[key]!==defaults[key] || (key==="years" && isBureau(filters.org))) url.searchParams.set(key,filters[key]);
    }
    url.hash=hash;
    return url;
}
export const quotaFor=(job,dept)=>dept && dept!==unknown ? job.departments?.[dept] : job.quota;
export const statusMatch=(job,status)=>status==="all" || job.open===(status==="open");
export function findResults(filters) {
    const org=normalize(filters.org.trim()),terms=words(filters.q);
    const base=records.filter(job=>job.date>=starts[filters.years] && job.date<=asOf &&
        job.orgKey.includes(org) &&
        (!filters.area || job.locations.includes(filters.area) || (filters.area==="跨縣市" && job.locations.length>1)) &&
        terms.every(term=>job.qualKey.includes(term) || (filters.scope==="work" && job.workKey.includes(term))));
    const scoped=base.filter(job=>!filters.dept || (filters.dept===unknown ? !job.units.length : job.units.includes(filters.dept)));
    const visible=scoped.filter(job=>statusMatch(job,filters.status)).sort((a,b)=>{
        const distance=a.distance-b.distance;
        if(filters.sort==="deadline" && distance) return distance;
        return (quotaFor(b,filters.dept)??-1)-(quotaFor(a,filters.dept)??-1) ||
            b.start.localeCompare(a.start) || a.org.localeCompare(b.org,"zh-Hant") || a.id.localeCompare(b.id);
    });
    return {base,scoped,visible};
}
export function annualRecords(years) {
    return records.filter(job=>job.org===bureau && job.date>=starts[years] && job.date<=asOf);
}
