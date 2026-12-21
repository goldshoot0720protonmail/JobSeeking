import {useEffect,useMemo,useState} from "react";
import archive from "./bureau-notices.json";
import bundled from "./bureau-updates.json";
import {mergeNotices,selectionUpdates} from "./bureauSync.js";
import {interval} from "./jobSync.js";

const cacheKey="jobseeking-bureau-v1";

function initialNotices(){
    try{
        return mergeNotices(bundled.notices,JSON.parse(localStorage.getItem(cacheKey)??"[]"));
    }catch{return bundled.notices;}
}

// The bureau and the DGPA XML have independent publication dates and failure modes.
export function useBureau(records){
    const [updates,setUpdates]=useState(initialNotices);
    const [status,setStatus]=useState("");
    useEffect(()=>{
        if(!/^https?:$/.test(location.protocol))return;
        let saved=initialNotices(),last=0,controller;
        function offline(){
            controller?.abort();
            setStatus("離線中，顯示已保存的衛生局公告。");
        }
        async function refresh(){
            if(!navigator.onLine)return offline();
            if(document.hidden){last=0;return;}
            controller?.abort();
            const request=controller=new AbortController();
            last=Date.now();
            const timer=setTimeout(()=>request.abort(),25000);
            try{
                const response=await fetch("/api/bureau-notices",{signal:request.signal});
                if(!response.ok)throw Error();
                const feed=await response.json();
                if(!feed.notices?.length)throw Error();
                const next=mergeNotices(saved,feed.notices);
                if(controller!==request || request.signal.aborted)return;
                saved=next;
                setUpdates(next);
                setStatus(feed.partial?"部分衛生局公告未能讀取，已保留先前資料。":"");
                try{localStorage.setItem(cacheKey,JSON.stringify(next));}catch{ /* Private browsing. */ }
            }catch{
                if(controller===request && navigator.onLine)setStatus("衛生局公告更新失敗，顯示已保存的資料。");
            }finally{clearTimeout(timer);}
        }
        function check(){if(!document.hidden && Date.now()-last>=interval)void refresh();}
        void refresh();
        const timer=setInterval(check,60000);
        window.addEventListener("online",refresh);
        window.addEventListener("offline",offline);
        document.addEventListener("visibilitychange",check);
        return ()=>{
            controller?.abort();
            controller=null;
            clearInterval(timer);
            window.removeEventListener("online",refresh);
            window.removeEventListener("offline",offline);
            document.removeEventListener("visibilitychange",check);
        };
    },[]);
    const notices=useMemo(()=>mergeNotices(archive,updates),[updates]);
    const updatedJobs=useMemo(()=>{
        const selections=selectionUpdates(records,updates);
        const linked=new Map();
        for(const job of records){
            if(selections[job.id])linked.set(job.id,{...job,selection:{...job.selection,...selections[job.id]}});
        }
        return linked;
    },[records,updates]);
    return {notices,updatedJobs,status};
}
