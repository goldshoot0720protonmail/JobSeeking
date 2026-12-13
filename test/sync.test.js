import test from "node:test";
import assert from "node:assert/strict";
import {isNewerReport,latestFeed,mergeFeed,periodStart,syncTime} from "../src/jobSync.js";
import {savedSnapshot} from "../src/jobCache.js";
import report from "../src/report.json" with {type:"json"};

test("主清單未滿六小時只讀一次，逾期或無法取得時採用較新的有效備援",async t=>{
    const primary={date:"2026-12-12",publishedAt:"2026-12-12T08:20:52.645Z"};
    const backup={...primary,publishedAt:"2026-12-12T14:20:52.645Z"};
    const now=t.mock.method(Date,"now",()=>Date.parse(backup.publishedAt)-1);
    const read=t.mock.fn(async url=>url.startsWith("/")?primary:backup);
    assert.equal(await latestFeed(read),primary);
    assert.equal(read.mock.callCount(),1);
    now.mock.mockImplementation(()=>Date.parse(backup.publishedAt));
    assert.equal(await latestFeed(read),backup);
    assert.equal(read.mock.callCount(),3);
    assert.equal(await latestFeed(async url=>{
        if(url.startsWith("/")) throw Error("timeout");
        return backup;
    }),backup);
    for(const invalid of [{...backup,date:"2026-12-11"},{...backup,publishedAt:null},null]){
        assert.equal(await latestFeed(async url=>{
            if(url.startsWith("/")) return primary;
            if(!invalid) throw Error("invalid XML");
            return invalid;
        }),primary);
    }
    await assert.rejects(latestFeed(async()=>{throw Error("offline");}),/offline/);
});

test("主站雖剛發布但落後本機時仍會檢查備援，相同版本不多讀",async t=>{
    const primary={date:"2026-12-12",publishedAt:"2026-12-12T09:00:00.000Z"};
    const backup={...primary,publishedAt:"2026-12-12T09:30:00.000Z"};
    t.mock.method(Date,"now",()=>Date.parse(backup.publishedAt));
    const read=t.mock.fn(async url=>url.startsWith("/")?primary:backup);
    const current={asOf:primary.date,lastSyncedAt:primary.publishedAt};
    assert.equal(await latestFeed(read,current),primary);
    assert.equal(read.mock.callCount(),1);
    assert.equal(await latestFeed(read,{...current,lastSyncedAt:"2026-12-12T17:15:00+08:00"}),backup);
    assert.equal(read.mock.callCount(),3);
});

test("快取讀取無回應時一秒後改用內建清單",async t=>{
    t.mock.timers.enable({apis:["setTimeout"]});
    const stalled=savedSnapshot(()=>new Promise(()=>{}));
    t.mock.timers.tick(1000);
    assert.equal(await stalled,null);
});

test("只採用較新且欄位、期間及識別碼完整的快取",async()=>{
    const job={id:"g1",title:"管理員",org:"桃園市政府衛生局",end:"2026-12-31",url:"https://example.org/job"};
    const cached={jobs:[job],report:{...report,lastSyncedAt:new Date(Date.parse(report.lastSyncedAt)+1000).toISOString()}};
    assert.equal(await savedSnapshot(async()=>cached),cached);
    for(const snapshot of [undefined,{...cached,report},{...cached,jobs:[]},{...cached,jobs:[job,job]},
        {...cached,jobs:[{...job,url:null}]},{...cached,jobs:[{...job,id:""}]},
        {...cached,report:{...cached.report,ranges:report.ranges.slice(0,1)}},
        {...cached,report:{...cached.report,ranges:report.ranges.map(([key,label,start])=>[key,label,start])}}]){
        assert.equal(await savedSnapshot(async()=>snapshot),null);
    }
});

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

test("同步收錄其他機關公告超過一年的當期職缺，排除尚未公告的資料",()=>{
    const row={id:"g1",org:"南投縣政府衛生局",title:"醫師",start:"2024-03-06",end:"2026-12-31",current:true};
    const rows=[row,{...row,id:"g2",start:"2026-12-15"}];
    const next=mergeFeed({jobs:[],report},{date:"2026-12-14",rows},"2026-12-14T01:00:00Z");
    assert.deepEqual(next.jobs.map(j=>j.id),["g1"]);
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
    assert.equal(isNewerReport({...last,asOf:"2027-02-29"},last),false);
    assert.equal(isNewerReport({...last,asOf:"2027-03"},last),false);
    assert.equal(isNewerReport(null,last),false);
    assert.equal(isNewerReport(last,null),true);
});
