import {load} from "cheerio/slim";
import {interviewDay, noticeUrl, validDate} from "../src/bureauSync.js";

const listUrl=page=>"https://dph.tycg.gov.tw/News.aspx?n=4221&sms=10123&page="+page+"&PageSize=20";
function isoDate(text){
    const match=/^(\d{3})[-/](\d{2})[-/](\d{2})$/.exec(text);
    if(!match)throw Error("無效的民國日期");
    const date=(Number(match[1])+1911)+"-"+match[2]+"-"+match[3];
    if(!validDate(date))throw Error("無效的公告日期");
    return date;
}
function phase(title){
    if(/錄取名單|甄選結果|正備取名單|錄取結果/.test(title))return "錄取";
    if(/面試名單|參加面試|面試合格|面試人員|初審合格|面試通知/.test(title))return "面試";
    if(/徵才|招募|甄選|徵求|招考|簡章|職缺/.test(title))return "徵才";
    return "其他";
}
export function parseList(html){
    const $=load(html);
    const notices=[];
    for(const row of $('tr:has(td[data-title="職稱"])')){
        const cell=name=>$(row).find('td[data-title="'+name+'"]');
        const link=cell("職稱").find("a");
        const url=new URL(link.attr("href")||"",listUrl(1));
        const id=url.searchParams.get("s");
        const title=link.text().trim(),publisher=cell("發布單位").text().trim();
        if(!/^\d+$/.test(id) || url.href!==noticeUrl(id) || !title || !publisher)
            throw Error("無法辨識衛生局公告");
        const date=isoDate(cell("日期").text().trim());
        const modified=cell("修改時間").text().trim();
        const notice={id,title,date,phase:phase(title),publisher,url:url.href};
        if(modified)notice.modified=isoDate(modified);
        notices.push(notice);
    }
    if(!notices.length || new Set(notices.map(n=>n.id)).size!==notices.length)
        throw Error("衛生局公告清單空白或重複");
    return notices;
}

export function readDetail(html,notice){
    const $=load(html);
    const title=$('meta[property="og:title"]').attr("content");
    const body=$(".essay .p").text().replace(/\s+/g,"");
    if(title?.trim()!==notice.title || !body)throw Error("無法核對公告內文");
    if(notice.phase==="面試"){
        const date=interviewDay(body,notice.date);
        return date?{interviewDate:date}:{};
    }
    // Only store an unambiguous no-hire outcome. Names and multi-role lists stay on the official site.
    return {vacant:/^正取[：:]從缺[。.]?$/.test(body)};
}

async function download(url,budget){
    const response=await fetch(url,{redirect:"error",signal:AbortSignal.any([budget,AbortSignal.timeout(5000)])});
    if(!response.ok)throw Error("HTTP "+response.status);
    return response.text();
}

export async function loadNotices(request=download){
    const notices=[];
    const budget=AbortSignal.timeout(18000);
    let partial=false;
    for(let page=1;page<=3;page++){
        try{
            const rows=parseList(await request(listUrl(page),budget));
            notices.push(...rows);
            if(rows.length<20)break;
        }catch(error){
            if(page===1)throw error;
            partial=true;
            break;
        }
    }
    const details=notices.filter(n=>n.phase==="錄取" ||
        (n.phase==="面試" && !interviewDay(n.title,n.date)));
    for(let i=0;i<details.length;i+=3){
        if(budget.aborted){partial=true;break;}
        await Promise.all(details.slice(i,i+3).map(async n=>{
            try{Object.assign(n,readDetail(await request(n.url,budget),n));}
            catch{partial=true;}
        }));
    }
    return {notices,partial};
}
