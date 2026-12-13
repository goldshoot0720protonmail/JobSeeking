import jobsUrl from "./jobs.json?url";
import report from "./report.json" with {type:"json"};
import {createCatalog} from "./model.js";
import {interval,latestFeed,mergeFeed} from "./jobSync.js";
import {savedSnapshot,saveSnapshot} from "./jobCache.js";

const isWeb = /^https?:$/.test(location.protocol);

function prepare(snapshot) {
    return {snapshot,catalog:createCatalog(snapshot)};
}

async function initialData() {
    if(isWeb) {
        try {
            const cached = await savedSnapshot();
            if(cached) return prepare(cached);
        } catch {
            // 瀏覽器停用儲存空間或快取內容已損壞時，仍可使用隨附清單。
        }
    }
    const response = await fetch(jobsUrl,{signal:AbortSignal.timeout?.(45000)});
    if(!response.ok) throw Error("內建職缺清單無法讀取");
    return prepare({jobs:await response.json(),report});
}

export async function startJobData(render) {
    let current = await initialData();
    if(!isWeb) {
        render(current.catalog,"離線檔案");
        return;
    }

    let busy=false, nextAttempt=0, timer;
    async function synchronize() {
        if(busy) return;
        if(document.hidden) {
            nextAttempt=0;
            return;
        }
        busy=true;
        nextAttempt=Date.now()+interval;
        clearTimeout(timer);
        timer=setTimeout(synchronize,interval);
        render(current.catalog,"正在同步職缺…");
        try {
            const feed=await latestFeed(undefined,current.snapshot.report);
            if(feed.date<current.snapshot.report.asOf) {
                render(current.catalog,"同步來源日期較早，保留較新的職缺清單",synchronize);
                return;
            }
            const snapshot=mergeFeed(current.snapshot,feed,feed.publishedAt || new Date().toISOString());
            if(snapshot!==current.snapshot) {
                current=prepare(snapshot);
                void saveSnapshot(snapshot).catch(()=>{});
            }
            render(current.catalog,"");
        } catch {
            render(current.catalog,"同步未完成",synchronize);
        } finally {
            busy=false;
        }
    }
    if(document.hidden) render(current.catalog,"");
    document.addEventListener("visibilitychange",()=>{
        if(!document.hidden && Date.now()>=nextAttempt) void synchronize();
    });
    window.addEventListener("online",synchronize);
    void synchronize();
}
