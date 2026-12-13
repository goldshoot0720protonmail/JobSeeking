import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {gzipSync} from "node:zlib";
import jobs from "../src/jobs.json" with {type:"json"};
import report from "../src/report.json" with {type:"json"};
import {bureau,createCatalog,defaults} from "../src/model.js";
import {readArchive,requiredYears} from "../src/history.js";
import {periodStart} from "../src/jobSync.js";

const base=createCatalog({jobs,report});
const files=report.history;

test("依查詢期間、詳情及收藏定位分年檔，衛生局統計與近期公告不需另外下載",()=>{
    const filesFor=(filters,hash="#list",saved=[])=>requiredYears(files,base,{...defaults,...filters},hash,new Set(saved)).map(f=>f.year);
    assert.deepEqual(filesFor({years:"all"}),[]);
    assert.deepEqual(filesFor({org:""}),[]);
    assert.deepEqual(filesFor({org:"",years:"1"}),["2025","2026"]);
    assert.deepEqual(filesFor({org:"",years:"all"}),Array.from({length:11},(_,i)=>String(2016+i)));
    assert.deepEqual(filesFor({org:"",years:"all"},"#job=g1151201455"),[]);
    assert.deepEqual(filesFor({},"#job=h2016-1234"),["2016"]);
    assert.deepEqual(filesFor({},"#saved",["g1090100001","h2020-123","h2024-c444","food1013"]),["2020","2024"]);
});

test("歷史清單支援主機自動解壓，損壞、內容不符或缺頁須顯示錯誤",async()=>{
    const row={id:"h2016-123",start:"2016-01-02",current:false,org:"甲",area:"桃園市",title:"技士"};
    const file={year:"2016",count:1,through:row.start};
    const json=JSON.stringify([row]);
    for(const bytes of [json,gzipSync(json)]) assert.deepEqual(await readArchive(new Response(bytes),file),[row]);
    for(const response of [new Response(null,{status:404}),new Response("[]"),new Response(gzipSync(json).subarray(0,12)),
        new Response(JSON.stringify([{...row,current:true}])),new Response(JSON.stringify([{...row,area:"臺北市"}]))]){
        await assert.rejects(readArchive(response,file));
    }
});

test("桃園市歷史公告各年筆數、來源、識別碼、期間及名額均可核對",async()=>{
    const combined=jobs.slice();
    for(const file of files){
        const bytes=await readFile(new URL("../src/history/"+file.year+".json.gz",import.meta.url));
        const rows=await readArchive(new Response(bytes),file);
        assert.equal(rows.at(-1).start,file.through);
        assert.ok(rows.every(j=>j.org!==bureau && j.start<base.starts["1m"]));
        combined.push(...rows);
    }
    const official=new Set();
    for(const j of combined){
        for(const date of [j.start||j.end,j.end]) assert.equal(new Date(date).toISOString().slice(0,10),date,j.id);
        assert.ok(j.start<=j.end && j.start<=report.asOf && (j.start||j.end)>=base.starts.all,j.id);
        assert.ok(j.quota===null || Number.isInteger(j.quota) && j.quota>=0,j.id);
        assert.ok(!j.reserve || /^\d+$/.test(j.reserve),j.id);
        if(j.departments && Object.values(j.departments).every(n=>n!==null))
            assert.equal(Object.values(j.departments).reduce((sum,n)=>sum+n,0),j.quota,j.id);
        const source=new URL(j.url);
        assert.equal(source.protocol,"https:",j.id);
        const link=j.official?new URL(j.official):source;
        if(link.hostname==="web3.dgpa.gov.tw"){
            const id=link.searchParams.get("work_id");
            assert.match(id,/^\d{10}$/,j.id);
            assert.ok(!official.has(id),"重複的官方編號 "+id);
            official.add(id);
        }
    }
    const catalog=createCatalog({jobs:combined,report});
    const ty=combined.filter(j=>j.area.split(" ").includes("桃園市"));
    assert.equal(ty.length,22340);
    assert.equal(new Set(ty.map(j=>j.org)).size,566);
    assert.equal(ty.filter(j=>j.current).length,228);
    const all={...defaults,org:"",q:"",years:"all"};
    for(const [years] of catalog.periodOptions){
        const start=periodStart(report.asOf,years);
        const {visible,statusCounts}=catalog.findResults({...all,years});
        const expected=ty.filter(j=>(j.start||j.end)>=start);
        assert.equal(visible.length,expected.length,years);
        assert.equal(statusCounts.open,expected.filter(j=>j.current && j.end>=report.asOf).length);
        assert.equal(statusCounts.all,statusCounts.open+statusCounts.past);
    }
    for(const [title,id] of [["工程助理","g1151201728"],["約用資訊工程師","g1151201455"]]){
        const matches=catalog.findResults({...defaults,org:"",title,years:"1",status:"open"}).visible;
        assert.ok(matches.some(j=>j.id===id),title);
    }
    const postings=catalog.findResults({...all,title:"專案管理員"}).visible;
    assert.ok(postings.some(j=>j.id==="pdf-food-240419" && j.end==="2024-04-19" && !j.qual.includes("資訊")));
});
