import test from "node:test";
import assert from "node:assert/strict";
import {isNewerReport,mergeFeed,periodStart,syncTime} from "../src/jobSync.js";

test("同步保留公告識別碼與人工核對，撤下的職缺轉為歷史",()=>{
    const url="https://web3.dgpa.gov.tw/want03front/ap/wantf00001_1.aspx?work_id=123";
    const existing={id:"42",org:"桃園市政府衛生局",official:url,url:"https://dgpajobs.talllkai.com/Job/42",departments:{"健康促進科":1},quota:1,current:true,selection:{resultDate:"2026/12/08"}};
    const base={jobs:[existing,{id:"old",url:"https://example.org",current:true}],report:{asOf:"2026-12-08",ranges:[["1m","近一個月","2026-11-08","#unitOverview-1m"]]}};
    const row={id:"g123",url,org:existing.org,start:"2026-12-01",end:"2026-12-28",quota:3,current:true};
    const next=mergeFeed(base,{date:"2026-12-09",rows:[row]},"2026-12-08T17:04:05Z");
    assert.equal(next.jobs.length,2);
    assert.deepEqual(next.jobs[0].departments,{"健康促進科":3});
    assert.equal(next.jobs[0].url,existing.url);
    assert.deepEqual(next.jobs[0].selection,existing.selection);
    assert.equal(next.jobs[1].current,false);
    assert.equal(base.jobs[1].current,true);
    assert.equal(next.report.ranges[0][2],"2026-11-09");
    assert.equal(syncTime(next.report.lastSyncedAt),"2026/12/09 01:04:05");
    assert.throws(()=>mergeFeed(next,{date:"2026-12-07",rows:[]},null));
    assert.equal(periodStart("2024-03-31","1m"),"2024-02-29");
});

test("同一批清單或較舊的同步不重建索引，時間依實際時刻比較",()=>{
    const current={jobs:[{id:"kept",current:true}],report:{asOf:"2026-12-09",lastSyncedAt:"2026-12-09T08:00:00+08:00",ranges:[]}};
    const feed={date:"2026-12-09",rows:[]};
    assert.equal(mergeFeed(current,feed,"2026-12-09T00:00:00.000Z"),current);
    assert.equal(mergeFeed(current,feed,"2026-12-08T23:59:59.999Z"),current);
    assert.notEqual(mergeFeed(current,feed,"2026-12-09T00:00:00.001Z"),current);
});

test("同步快取依公告日期、驗證時間排序，無效資料不能覆蓋原快取",()=>{
    const last={asOf:"2026-12-09",lastSyncedAt:"2026-12-09T08:00:00Z"};
    assert.equal(isNewerReport(last,last),false);
    assert.equal(isNewerReport({...last,asOf:"2026-12-08",lastSyncedAt:"2026-12-09T23:00:00Z"},last),false);
    assert.equal(isNewerReport({...last,asOf:"2026-12-10"},last),true);
    assert.equal(isNewerReport({...last,lastSyncedAt:"bad"},last),false);
    assert.equal(isNewerReport(null,last),false);
    assert.equal(isNewerReport(last,null),true);
});
