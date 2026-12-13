import test from "node:test";
import assert from "node:assert/strict";
import {bureau,createCatalog,defaults,unknown} from "../src/model.js";
import jobs from "../src/jobs.json" with {type:"json"};
import report from "../src/report.json" with {type:"json"};

const catalog = createCatalog({jobs,report});
const {annualRecords,asOf,divisions,findResults,records,starts} = catalog;

test("食品管理暨檢驗科專案管理員保留三條資格途徑與備取上限",()=>{
    const job=records.find(j=>j.id==="food1013");
    assert.equal(job.quota,2);
    assert.equal(job.reserve,"4");
    assert.equal(job.reserveLimit,true);
    assert.match(job.qual,/（一）.*食品衛生檢驗/);
    assert.match(job.qual,/（二）.*資訊.*護理/);
    assert.match(job.qual,/（三）.*專科.*工作經驗/);
    assert.match(job.qual,/夜間及假日/);
    assert.match(job.contact,/115年11月27日/);
    assert.match(job.addr,/縣府路11號/);
});

test("首頁三個預設值和仍在報名的六筆公告",()=>{
    assert.deepEqual([defaults.org,defaults.area,defaults.q,defaults.years,defaults.p],[bureau,"桃園市","資訊","1m",1]);
    const {visible}=findResults({...defaults,status:"open"});
    assert.deepEqual(visible.map(j=>[j.id,j.quota]),[["197945",2],["200153",5],["200159",2],["200141",1],["200148",1],["200165",1]]);
    assert.ok(visible.every(x=>x.end>=asOf && x.qualKey.includes("資訊") && x.url.startsWith("https://")));
    assert.equal(visible.filter(x=>x.units.includes("健康促進科")).length,5);
});
test("逐筆核對後僅按可辨識的單位職掌歸科",()=>{
    const reviewed=records.filter(j=>j.unitReview);
    assert.equal(reviewed.length,13);
    assert.deepEqual(reviewed.filter(j=>j.units.length).map(j=>j.id).sort(),["10850","17158","56290","751"]);
    assert.ok(reviewed.filter(j=>j.units.length).every(j=>j.units.includes("綜合企劃科") && j.unitSource.startsWith("https://ws.tycg.gov.tw/")));
    for(const [dept,count] of [["綜合企劃科",7],[unknown,9]]){
        assert.equal(findResults({...defaults,years:"all",dept,area:""}).visible.length,count);
    }
});
test("八個期間的全局、各科與未載科別的筆數符合職缺列表",()=>{
    assert.equal(new Set(records.map(j=>j.id)).size,records.length);
    const units=divisions.filter(n=>n.endsWith("科"));
    assert.equal(units.length,8);
    for(const [years,total,info] of [["1m",25,6],["3m",57,13],["6m",127,36],["1",238,64],["3",328,88],["5",377,98],["10",499,106],["all",525,107]]){
        const data=annualRecords(years);
        assert.equal(data.length,total);
        assert.equal(data.filter(j=>j.qualKey.includes("資訊")).length,info);
        for(const dept of ["",...units,unknown])for(const q of ["","資訊"]){
            const {visible}=findResults({...defaults,area:"",dept,q,years});
            const expected=data.filter(j=>(dept===unknown?!j.units.length:!dept || j.units.includes(dept)) && j.qualKey.includes(q));
            assert.deepEqual(new Set(visible.map(j=>j.id)),new Set(expected.map(j=>j.id)));
            assert.ok(visible.every(j=>j.date>=starts[years] && j.date<=asOf));
        }
    }
});

test("各期間依公告日期計算，十年與全部涵蓋不同的 2016 年公告",()=>{
    assert.deepEqual([starts["1m"],starts["3m"],starts["6m"],starts["10"],starts.all],
        ["2026-11-09","2026-09-09","2026-06-09","2016-12-09","2016-01-01"]);
    assert.ok(!annualRecords("3m").some(j=>j.id==="185927"));
    assert.ok(annualRecords("6m").some(j=>j.id==="185927"));
    assert.ok(annualRecords("all").some(j=>j.id==="84417" && j.qualKey.includes("資訊")));
    assert.ok(!annualRecords("10").some(j=>j.id==="84417"));
});

test("官方面試及錄取名單綁定實際科別、職缺與梯次",()=>{
    const lookup=id=>records.find(j=>j.id===id);
    const plan=lookup("dph2012982");
    assert.deepEqual([plan.start,plan.end,plan.quota,plan.reserve],["2026-12-01","2026-12-07",1,"2"]);
    assert.ok(plan.selection.recruitPdf.startsWith("https://ws.tycg.gov.tw/Download.ashx?"));
    assert.ok(plan.selection.interviewUrl.endsWith("s=2026665"));
    assert.equal(plan.selection.resultUrl,undefined);
    assert.equal(lookup("185927").selection.resultDate,"2026/10/22");
    assert.notEqual(lookup("food1008").selection.resultUrl,lookup("185927").selection.resultUrl);
    assert.notEqual(lookup("193927").selection.interviewNames,lookup("193929").selection.interviewNames);
    assert.equal(lookup("191755").selection,undefined);
});

test("同一頁的各科選項與狀態筆數依其餘條件分別統計，跨科只計一次全局",()=>{
    const base={org:bureau,area:"桃園市",qual:"護理 資訊",start:"2026-12-01",end:"2026-12-25",current:true};
    const local=createCatalog({report,jobs:[
        {...base,id:"a",departments:{"甲科":1,"乙科":3},quota:4},
        {...base,id:"b",departments:{"甲科":2},current:false,quota:2},
        {...base,id:"c",quota:1},
        {...base,id:"d",area:"新北市",qual:"護理",title:"資訊",quota:3}
    ]});
    const {unitCounts,statusCounts,visible}=local.findResults({...defaults,dept:"甲科",status:"open"});
    assert.deepEqual(Object.fromEntries(unitCounts),{"":2,"甲科":1,"乙科":1,[unknown]:1});
    assert.deepEqual(statusCounts,{all:2,open:1,past:1});
    assert.deepEqual(visible.map(j=>j.id),["a"]);
    assert.deepEqual(local.findResults({...defaults,dept:"甲科",sort:"quota"}).visible.map(j=>j.id),["b","a"]);
    assert.equal(local.findResults({...defaults,scope:"work",q:"資訊、護理",area:""}).visible.length,4);
    assert.deepEqual(local.summarize("1m","護理，資訊"),{
        summary:[{unit:"甲科",all:2,info:2},{unit:"乙科",all:1,info:1}],
        total:4,totalInfo:3,unassigned:2,unknownInfo:1
    });
});

test("職稱以單一片語比對完整或部分名稱，能搭配資格、地點與報名狀態",()=>{
    const base={org:"桃園市龜山區公所",area:"桃園市",start:"2026-12-01",end:"2026-12-17",current:true,qual:"資訊相關科系"};
    const local=createCatalog({report,jobs:[
        {...base,id:"a",title:"工程助理"},
        {...base,id:"b",title:"工程助理（Ａ 組）",current:false},
        {...base,id:"c",title:"約用資訊工程師",org:"衛生福利部桃園療養院"},
        {...base,id:"d",title:"技士",label:"工程助理",qual:"工程助理 資訊",duties:"工程助理"},
        {...base,id:"e",title:"工程助理",qual:"土木"},
        {...base,id:"f",title:"工程助理",area:"新北市"}
    ]});
    const filters={...defaults,org:"",title:" 工程助理 ",status:"open"};
    const results=local.findResults(filters);
    assert.deepEqual(results.visible.map(j=>j.id),["a"]);
    assert.deepEqual(results.statusCounts,{all:2,open:1,past:1});
    const ids=values=>local.findResults({...filters,...values}).visible.map(j=>j.id).sort();
    assert.deepEqual(ids({title:"約用資訊工程師"}),["c"]);
    assert.deepEqual(ids({title:"工程"}),["a","c"]);
    assert.deepEqual(ids({q:"",scope:"work"}),["a","e"]);
    assert.deepEqual(ids({title:"助理(a 組)",status:"all"}),["b"]);
    assert.deepEqual(ids({title:"工程 助理"}),[]);
});

test("不限機關及指定其他機關時，單一職稱可依公告起日切換全部八種期間",()=>{
    const base={org:"桃園市龜山區公所",area:"桃園市",title:"工程助理",qual:"資訊",end:asOf};
    const local=createCatalog({report,jobs:Object.values(starts).map(start=>({...base,id:start,start}))});
    for(const org of ["",base.org]) for(const [years] of local.periodOptions){
        const filters={...defaults,org,years,title:"工程助理"};
        const url=local.filterUrl(filters,"#results","https://example.org/");
        assert.deepEqual(local.readFilters(url),filters);
        const expected=Object.values(starts).filter(start=>start>=starts[years]);
        assert.deepEqual(local.findResults(filters).visible.map(j=>j.start).sort(),expected.sort());
    }
});

test("網址還原保留查詢、頁碼與統計錨點，移除其他機關無法操作的科別",()=>{
    const base="https://example.org/";
    const filters={...defaults,years:"5",dept:"健康促進科",area:"",q:"公衛 資訊",scope:"work",p:3};
    const url=catalog.filterUrl(filters,"#results",base);
    assert.deepEqual(catalog.readFilters(url),filters);
    url.hash="#unitOverview-10";
    assert.equal(catalog.readFilters(url).years,"10");
    url.searchParams.set("org","教育部");
    const other=catalog.readFilters(url);
    assert.equal(other.dept,"");
    assert.equal(other.years,"10");
    assert.equal(catalog.readFilters(new URL("?org=&q=&years=1#list",base)).years,"1");
    assert.deepEqual(catalog.readFilters(new URL("?dept=x&status=x&p=-1&sort=x&scope=x&years=x",base)),defaults);
});

test("切換快照後，原先的查詢與期間不受影響",()=>{
    const next=createCatalog({jobs:[jobs[0]],report:{...report,asOf:"2027-02-28",
        ranges:[["1m","近一個月","2027-01-28","#recent"]]}});
    assert.equal(next.overviewHash["1m"],"#recent");
    assert.equal(next.starts["1m"],"2027-01-28");
    assert.equal(next.findResults(defaults).visible.length,0);
    assert.equal(catalog.starts["1m"],"2026-11-09");
    assert.equal(catalog.findResults(defaults).visible.length,6);
    assert.throws(()=>createCatalog({report,jobs:[jobs[0],jobs[0]]}),/識別碼/);
});

test("各科統計與點選後的資格搜尋共用多詞比對，涵蓋全局與未載科別",()=>{
    for(const [years] of catalog.periodOptions) {
        const q="資訊、護理";
        const {summary,total,totalInfo,unassigned,unknownInfo}=catalog.summarize(years,q);
        const rows=[...summary,{unit:"",info:totalInfo,all:total},{unit:unknown,info:unknownInfo,all:unassigned}];
        for(const {unit,info,all} of rows) {
            const f={...defaults,years,area:"",dept:unit};
            assert.equal(findResults({...f,q}).visible.length,info);
            assert.equal(findResults({...f,q:""}).visible.length,all);
        }
    }
});

test("調整篩選回到第一頁，換頁保留條件，切換機關只重設科別並保留期間",()=>{
    const initial={...defaults,dept:"健康促進科",years:"5",p:4};
    const edited=catalog.changeFilters(initial,{q:"護理"});
    assert.deepEqual(edited,{...initial,q:"護理",p:1});
    assert.deepEqual(catalog.changeFilters(edited,{p:2}),{...edited,p:2});
    assert.deepEqual(catalog.changeFilters(initial,{title:"研究助理"}),{...initial,title:"研究助理",p:1});
    assert.deepEqual(catalog.changeFilters(initial,{org:"教育部"}),{...defaults,org:"教育部",years:"5"});
    assert.equal(initial.p,4);
});

test("桃園市專案管理員依資格和公告期間查詢，保留歷史名額及不同梯次",()=>{
    const filters={...defaults,org:"",title:"專案管理員",years:"all"};
    const {visible}=findResults(filters);
    assert.equal(visible.length,39);
    for(const [id,end,quota,reserve] of [
        ["g1120200889","2023-02-08",3,"6"],["g1150402994","2026-04-30",2,"2"],
        ["med0427","2026-04-27",1,"2"],["g1150703062","2026-07-17",1,"2"]
    ]){
        const matches=visible.filter(j=>j.id===id);
        assert.deepEqual(matches.map(j=>[j.end,j.quota,j.reserve]),[[end,quota,reserve]]);
        assert.match(matches[0].url,/^https:\/\/www\.(civilgroup\.org|publicjob\.tw)\//);
        assert.ok(matches[0].contact && matches[0].duties);
    }
    assert.equal(catalog.byId.get("med0427").start,"2026-04-22");
    assert.ok(!findResults({...filters,years:"1"}).visible.some(j=>j.id==="g1120200889"));
});
