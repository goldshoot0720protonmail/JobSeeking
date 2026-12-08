import test from "node:test";
import assert from "node:assert/strict";
import {annualRecords,asOf,bureau,defaults,findResults,records,starts} from "../src/model.js";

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
    assert.deepEqual([defaults.org,defaults.area,defaults.q],[bureau,"桃園市","資訊"]);
    const {visible}=findResults({...defaults,status:"open"});
    assert.deepEqual(visible.map(j=>[j.id,j.quota]),[["197945",2],["200153",5],["200159",2],["200141",1],["200148",1],["200165",1]]);
    assert.ok(visible.every(x=>x.end>=asOf && x.qualKey.includes("資訊") && x.url.startsWith("https://")));
    assert.equal(visible.filter(x=>x.units.includes("健康促進科")).length,5);
});
test("各科近一年、三年、五年統計和點入的職缺相符",()=>{
    assert.equal(new Set(records.map(j=>j.id)).size,records.length);
    for(const [years,total] of [["1",225],["3",302],["5",344]]){
        const data=annualRecords(years);
        assert.equal(data.length,total);
        const units=[...new Set(data.flatMap(j=>j.units))].filter(n=>n.endsWith("科"));
        assert.equal(units.length,8);
        for(const dept of units)for(const q of ["","資訊"]){
            const {visible}=findResults({...defaults,area:"",dept,q,years});
            assert.equal(visible.length,data.filter(j=>j.units.includes(dept) && j.qualKey.includes(q)).length);
            assert.ok(visible.every(j=>j.date>=starts[years] && j.date<=asOf));
        }
    }
});
