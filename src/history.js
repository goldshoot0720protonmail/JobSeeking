import {bureau,normalize} from "./model.js";

// 有事求人編號的公告沿用 g + 民國年編號，其餘用 h + 西元公告年定位分檔。
export function archiveYear(id) {
    if(/^g\d{10}$/.test(id)) return String(1911+Number(id.slice(1,4)));
    return /^h(\d{4})-/.exec(id)?.[1];
}

export function requiredYears(files,catalog,filters,hash,saved) {
    const missing=new Set();
    const need=id=>{if(!catalog.byId.has(id)) missing.add(archiveYear(id));};
    if(hash.startsWith("#job=")) need(hash.slice(5));
    else if(hash==="#saved") saved.forEach(need);
    else if(hash!=="#official-notices" && normalize(filters.org.trim())!==normalize(bureau)) {
        const start=catalog.starts[filters.years];
        for(const file of files) if(file.through>=start) missing.add(file.year);
    }
    return files.filter(file=>missing.has(file.year));
}

export async function readArchive(response,{year,count,through}) {
    if(!response.ok) throw Error("歷史清單無法讀取");
    // 部分主機為 .gz 設定 Content-Encoding，瀏覽器已自動解壓。
    const bytes=new Uint8Array(await response.arrayBuffer());
    const content=bytes[0]===0x1f && bytes[1]===0x8b
        ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))
        : bytes;
    const jobs=await new Response(content).json();
    if(!Array.isArray(jobs) || jobs.length!==count || new Set(jobs.map(j=>j.id)).size!==count ||
        jobs.some(j=>archiveYear(j.id)!==year || !j.start.startsWith(year+"-") || j.start>through ||
            j.current!==false || !j.org || !j.title || !j.area.split(" ").includes("桃園市"))) {
        throw Error("歷史清單內容異常");
    }
    return jobs;
}
