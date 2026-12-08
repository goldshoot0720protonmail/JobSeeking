import test from "node:test";
import assert from "node:assert/strict";
import {annualRecords,asOf,bureau,defaults,divisions,findResults,records,starts,unknown} from "../src/model.js";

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
    for(const [years,total,info] of [["1m",25,6],["3m",56,12],["6m",123,32],["1",226,52],["3",305,65],["5",347,68],["10",468,75],["all",494,76]]){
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
