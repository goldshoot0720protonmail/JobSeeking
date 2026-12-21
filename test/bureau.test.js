import test from "node:test";
import assert from "node:assert/strict";
import {loadNotices,parseList,readDetail} from "../scripts/bureauFeed.js";
import {interviewDay,mergeNotices,noticeUrl,selectionUpdates} from "../src/bureauSync.js";
import jobs from "../src/jobs.json" with {type:"json"};
import bundled from "../src/bureau-updates.json" with {type:"json"};

const unit="測試科";
const job={id:"job",org:"桃園市政府衛生局",title:"業務助理（約用人員性質）",departments:{[unit]:1},
    start:"2026-11-01",end:"2026-11-27",quota:1,reserve:"2"};
const row=(id,date,title)=>`<tr><td data-title="日期">${date}</td>
    <td data-title="職稱"><a href="News_Content.aspx?n=4221&amp;s=${id}">${title}</a></td>
    <td data-title="發布單位">${unit}</td><td data-title="修改時間">${date}</td></tr>`;
const resultTitle="公告測試科業務助理錄取名單(115年12月8日面試)";
const interviewTitle="測試科業務助理面試名單";
const list=`<table>${row("3","115-12-18",resultTitle)}${row("2","115-12-01",interviewTitle)}
    ${row("1","115-11-01","業務助理徵才（面試時間另行公告）")}</table>`;
const page=(title,body)=>`<meta property="og:title" content="${title}">
    <div class="essay"><div class="p"><p>${body}</p></div></div>`;
const result=parseList(list)[0];

test("由官網清單及公告內文依序連結徵才、面試、錄取，未載時刻不臆測",async()=>{
    const {notices,partial}=await loadNotices(async url=>{
        if(url===noticeUrl("2"))return page(interviewTitle,"面試時間：115年12月8日");
        if(url===noticeUrl("3"))return page(resultTitle,"正取： 從缺");
        return list;
    });
    assert.equal(partial,false);
    assert.deepEqual(notices.map(n=>n.phase),["錄取","面試","徵才"]);
    assert.deepEqual(selectionUpdates([job],notices).job,{
        recruitUrl:noticeUrl("1"),interviewUrl:noticeUrl("2"),interviewAt:"2026/12/08（時刻待核對）",
        resultUrl:noticeUrl("3"),resultDate:"2026/12/18",resultNames:"正取：從缺"
    });
    assert.equal(job.selection,undefined);
});

test("不得因同科、同日或同職稱而誤配，不覆蓋人工資料",()=>{
    const exact={...job,selection:{interviewAt:"2026/12/08 09:00"}};
    const other=[
        {...exact,title:"專案管理員"},
        {...exact,departments:{別科:1}},
        {...exact,selection:{interviewAt:"2026/12/07"}},
        {...exact,selection:{...exact.selection,resultUrl:noticeUrl("4")}},
        {...exact,org:"其他機關"},job
    ];
    for(const j of other)assert.equal(selectionUpdates([j],[result]).job,undefined);
    assert.equal(selectionUpdates([exact,{...exact,id:"two"}],[result]).job,undefined);
    assert.equal(selectionUpdates([exact],[result,{...result,id:"4",url:noticeUrl("4")}]).job,undefined);
    assert.equal(interviewDay("面試名單（115年12月8日截止）",result.date),undefined);
    assert.equal(interviewDay("12/31面試","2027-01-04"),"2026-12-31");
    assert.equal(interviewDay("115年2月30日面試",result.date),undefined);
});

test("個別公告無法讀取仍保留公告連結與先前核對結果，修正公告可撤回從缺",async()=>{
    const {notices,partial}=await loadNotices(async url=>{
        if(url.includes("News_Content"))throw Error("HTTP 428");
        return list;
    });
    assert.ok(partial);
    const prior={...result,vacant:true};
    const next=mergeNotices([prior],notices);
    assert.equal(next.length,3);
    assert.deepEqual(next[0],prior);
    assert.deepEqual(mergeNotices(next,notices),next);
    const updated={...result,vacant:false,modified:"2026-12-19"};
    assert.deepEqual(mergeNotices([prior],[updated,prior]),[updated]);
    assert.throws(()=>readDetail(page("其他公告","正取：從缺"),result));
    assert.equal(readDetail(page(resultTitle,"正取：從缺，另案正取一名"),result).vacant,false);
    assert.throws(()=>parseList("<html>Access denied</html>"));
    assert.throws(()=>parseList(list.replace("News_Content.aspx","https://example.org/News_Content.aspx")));
    assert.throws(()=>mergeNotices(next,[{...result,url:"javascript:alert(1)"}]));
});

test("食品科業務助理從缺，原名額、截止日與同梯次專案管理員不受影響",()=>{
    const fields=selectionUpdates(jobs,bundled.notices);
    assert.deepEqual({...fields},bundled.selections);
    const assistant=jobs.find(j=>j.id==="191736");
    const manager=jobs.find(j=>j.id==="food1013");
    assert.equal(assistant.selection.interviewUrl,manager.selection.interviewUrl);
    assert.deepEqual([assistant.quota,assistant.reserve,assistant.reserveLimit,assistant.end],[1,"2",true,"2026-11-27"]);
    assert.deepEqual(fields[assistant.id],{resultUrl:noticeUrl("2071768"),resultDate:"2026/12/18",resultNames:"正取：從缺"});
    assert.notEqual(fields[manager.id]?.resultUrl,noticeUrl("2071768"));
});
