import {readFile, rename, writeFile} from "node:fs/promises";
import {loadNotices} from "./bureauFeed.js";
import {mergeNotices, selectionUpdates} from "../src/bureauSync.js";
import jobs from "../src/jobs.json" with {type:"json"};

const target=new URL("../src/bureau-updates.json",import.meta.url);
const temporary=new URL(target.href+".tmp");
const saved=JSON.parse(await readFile(target,"utf8"));
const feed=await loadNotices().catch(error=>{
    if(!process.argv.includes("--use-saved") || !saved.notices.length)throw error;
    console.warn("衛生局暫時無法連線，使用已保存的公告。",error.message);
    return {notices:[],partial:true};
});
const notices=mergeNotices(saved.notices,feed.notices);
const selections=selectionUpdates(jobs,notices);
await writeFile(temporary,JSON.stringify({notices,selections},null,2)+"\n");
await rename(temporary,target);
console.log("衛生局公告",feed.notices.length,"則，累計",notices.length,"則，對應",Object.keys(selections).length,"筆職缺");
if(feed.partial)console.warn("部分分頁或公告內文無法讀取，保留已取得的資料。");
