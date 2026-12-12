import React from "react";
import {normalize} from "./model.js";

// 一個原文字元可能展開為多個搜尋字元（例如 … → ...），也可能由組合字元縮成一個。
const graphemes=Intl.Segmenter && new Intl.Segmenter("zh-Hant",{granularity:"grapheme"});
function sourceOffsets(text){
    const offsets=[];
    const chunks=graphemes?.segment(text) ?? text.matchAll(/.\p{Mark}*/gsu);
    for(const chunk of chunks){
        const segment=chunk.segment??chunk[0];
        const index=chunk.index;
        const span={start:index,end:index+segment.length};
        const length=normalize(segment).length;
        for(let i=0;i<length;i++) offsets.push(span);
    }
    return offsets;
}

function findRanges(text,terms){
    if(!terms.length || !text) return [];
    const key=normalize(text);
    const hits=[];
    for(const term of new Set(terms)){
        for(let i=key.indexOf(term);i>=0;i=key.indexOf(term,i+1)){
            hits.push({start:i,end:i+term.length});
        }
    }
    if(!hits.length) return [];
    hits.sort((a,b)=>a.start-b.start);
    const offsets=key.length!==text.length || /\p{Mark}/u.test(text)?sourceOffsets(text):null;
    const ranges=[];
    for(const hit of hits){
        const start=offsets?.[hit.start]?.start??hit.start;
        const end=offsets?.[hit.end-1]?.end??hit.end;
        const last=ranges.at(-1);
        if(last && start<last.end) last.end=Math.max(last.end,end);
        else ranges.push({start,end});
    }
    return ranges;
}

export function Highlight({text="",terms,excerpt=false}){
    const ranges=findRanges(text,terms);
    if(!ranges.length && !excerpt) return text;
    let start=excerpt?Math.max(0,(ranges[0]?.start??0)-8):0;
    let end=excerpt?start+125:text.length;
    // 摘要的頭尾不能切斷 UTF-16 代理對。
    if(start && /[\uDC00-\uDFFF]/.test(text[start])) start--;
    if(end<text.length && /[\uDC00-\uDFFF]/.test(text[end])) end++;
    const parts=[];
    if(start) parts.push("…");
    let cursor=start;
    for(const range of ranges){
        if(range.start>=end) break;
        parts.push(text.slice(cursor,range.start),<mark key={range.start}>{text.slice(range.start,range.end)}</mark>);
        cursor=range.end;
    }
    parts.push(text.slice(cursor,end));
    if(text.length>Math.max(cursor,end)) parts.push("…");
    return parts;
}

export function Excerpt({source,label,terms}){
    const text=source?.replace(/\s+/g," ");
    return <p className="snippet"><span>{label}</span>
        {text?<Highlight text={text} terms={terms} excerpt/>:"詳見公告"}</p>;
}
