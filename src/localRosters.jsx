import React, {useEffect,useState} from "react";

const metadata=Object.values(import.meta.glob("../名單/*.json",{eager:true,import:"default"}));
const pdfs=import.meta.glob("../名單/*.pdf",{eager:true,query:"?inline",import:"default"});
const available=metadata.filter(item=>pdfs["../名單/"+item.file]);

export function jobRosters(job,stage){
    const selected=job.selection||{};
    return available.filter(item=>item.stage===stage && (item.jobs?.includes(job.id) ||
        (item.kind==="official" && item.sourceUrl===selected[stage+"Pdf"]) ||
        (item.wholeNotice && selected[stage+"Url"]==="https://dph.tycg.gov.tw/News_Content.aspx?n=4221&s="+item.notice)));
}
export function noticeRosters(id){return available.filter(item=>item.notice===id);}

export function LocalRosterLink({item}){
    const [href,setHref]=useState("");
    useEffect(()=>{
        const resource=pdfs["../名單/"+item.file];
        if(!resource.startsWith("data:")){
            setHref(resource);
            return;
        }
        const encoded=resource.slice(resource.indexOf(",")+1);
        const bytes=Uint8Array.from(atob(encoded),ch=>ch.charCodeAt(0));
        const url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
        setHref(url);
        return ()=>URL.revokeObjectURL(url);
    },[item]);
    const label=item.stage==="interview"?"面試名單":"錄取名單";
    return href && <a href={href} target="_blank" rel="noreferrer">
        開啟本地{label} PDF（{item.kind==="official"?"官方原檔":"官網網頁另存"}）</a>;
}
