import report from "./report.json" with {type:"json"};
import {isNewerReport,periodStart} from "./jobSync.js";

// 同一個版本的快取應保留內建期間與錨點，只有起算日隨資料日調整。
function usableSnapshot(snapshot) {
    const {jobs,report:cached}=snapshot??{};
    if(!isNewerReport(cached,report) || !Array.isArray(jobs) || !jobs.length ||
        !Array.isArray(cached.ranges) || cached.ranges.length!==report.ranges.length) return false;
    if(!report.ranges.every(([key,label,,hash],index)=>{
        const range=cached.ranges[index];
        return range?.[0]===key && range[1]===label && range[2]===periodStart(cached.asOf,key) && range[3]===hash;
    })) return false;
    const ids=new Set();
    for(const job of jobs) {
        if(!job || ![job.id,job.org,job.title,job.url,job.end].every(value=>typeof value==="string" && value) ||
            ids.has(job.id) || !/^https?:\/\//.test(job.url)) return false;
        ids.add(job.id);
    }
    return true;
}

function openCache(){
    return new Promise((resolve,reject)=>{
        const request=indexedDB.open("jobseeking-official-feed",1);
        request.onupgradeneeded=()=>request.result.createObjectStore("snapshots");
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
    });
}
async function readSnapshot(){
    const db=await openCache();
    try{
        return await new Promise((resolve,reject)=>{
            const request=db.transaction("snapshots").objectStore("snapshots").get(__CATALOG_VERSION__);
            request.onsuccess=()=>resolve(request.result);
            request.onerror=()=>reject(request.error);
        });
    }finally{db.close();}
}

export async function savedSnapshot(read=readSnapshot){
    // IndexedDB 被其他分頁阻擋時，不能讓首頁一直等候。
    let timer;
    try {
        const timeout=new Promise(resolve=>{timer=setTimeout(resolve,1000);});
        const snapshot=await Promise.race([read(),timeout]);
        return usableSnapshot(snapshot)?snapshot:null;
    } finally {
        clearTimeout(timer);
    }
}

export async function saveSnapshot(snapshot){
    const db=await openCache();
    try{
        await new Promise((resolve,reject)=>{
            const tx=db.transaction("snapshots","readwrite");
            const store=tx.objectStore("snapshots");
            const request=store.get(__CATALOG_VERSION__);
            request.onsuccess=()=>{
                const last=request.result;
                if(isNewerReport(snapshot.report,last?.report) || !usableSnapshot(last))
                    store.put(snapshot,__CATALOG_VERSION__);
            };
            tx.oncomplete=resolve;
            tx.onabort=()=>reject(tx.error);
        });
    }finally{db.close();}
}
