import jobsUrl from "./jobs.json?url";
import report from "./report.json" with {type:"json"};
import {createCatalog} from "./model.js";
import {interval,isNewerReport,mergeFeed,parseFeed,savedSnapshot,saveSnapshot} from "./jobSync.js";

const isWeb = /^https?:$/.test(location.protocol);

function prepare(snapshot) {
    return {snapshot,catalog:createCatalog(snapshot)};
}

async function initialData() {
    if(isWeb) {
        try {
            const cached = await savedSnapshot();
            if(isNewerReport(cached?.report,report)) return prepare(cached);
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

    let busy=false, lastAttempt=0;
    async function synchronize() {
        if(busy || document.hidden) return;
        busy=true;
        lastAttempt=Date.now();
        render(current.catalog,"正在同步職缺…");
        try {
            const response=await fetch("/feeds/official-jobs.xml",{cache:"no-cache",signal:AbortSignal.timeout?.(45000)});
            if(!response.ok) throw Error("來源無法讀取");
            const feed=parseFeed(await response.text());
            const snapshot=mergeFeed(current.snapshot,feed,feed.publishedAt || new Date().toISOString());
            if(snapshot!==current.snapshot) {
                current=prepare(snapshot);
                void saveSnapshot(snapshot).catch(()=>{});
            }
            render(current.catalog,"");
        } catch {
            render(current.catalog,"同步未完成，顯示已保存的職缺。");
        } finally {
            busy=false;
        }
    }
    function check() {
        if(Date.now()-lastAttempt>=interval) void synchronize();
    }
    if(document.hidden) render(current.catalog,"");
    setInterval(check,60000);
    document.addEventListener("visibilitychange",check);
    window.addEventListener("online",synchronize);
    void synchronize();
}
