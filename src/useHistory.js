import {useEffect,useMemo,useState} from "react";
import {createCatalog} from "./model.js";
import {readArchive,requiredYears} from "./history.js";
import report from "./report.json" with {type:"json"};

const assets=import.meta.glob("./history/*.json.gz",{eager:true,query:"?url",import:"default"});
const requests=new Map();

function loadYear(year) {
    if(!requests.has(year)) {
        const file=report.history.find(entry=>entry.year===year);
        const url=assets["./history/"+year+".json.gz"];
        const pending=fetch(url,{signal:AbortSignal.timeout?.(60000)})
            .then(response=>readArchive(response,file))
            .catch(error=>{requests.delete(year);throw error;});
        requests.set(year,pending);
    }
    return requests.get(year);
}

// 即時同步與 IndexedDB 只處理主清單。切換查詢時重用已下載年度，載齊才公布筆數。
export function useHistory(base,filters,hash,saved) {
    const [loaded,setLoaded]=useState(new Map());
    const [failed,setFailed]=useState("");
    const missing=requiredYears(report.history,base,filters,hash,saved)
        .filter(file=>!loaded.has(file.year)).map(file=>file.year).join(",");
    useEffect(()=>{
        if(!missing || failed===missing) return;
        let active=true;
        const years=missing.split(",");
        Promise.all(years.map(loadYear)).then(rows=>{
            if(active) setLoaded(previous=>new Map([...previous,...years.map((year,i)=>[year,rows[i]])]));
        },()=>{if(active) setFailed(missing);});
        return ()=>{active=false;};
    },[missing,failed]);

    const catalog=useMemo(()=>{
        if(!loaded.size) return base;
        const jobs=base.records.slice();
        // 同一個官方編號重新刊登時，以最新同步的版本為準。
        for(const rows of loaded.values()) for(const job of rows) if(!base.byId.has(job.id)) jobs.push(job);
        return createCatalog({jobs,report:base.report});
    },[base,loaded]);
    const retryHistory=failed && failed===missing?()=>setFailed(""):null;
    return {catalog,loading:Boolean(missing),retryHistory};
}
