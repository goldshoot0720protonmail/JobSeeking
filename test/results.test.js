import {after,test} from "node:test";
import assert from "node:assert/strict";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {createServer} from "vite";
import {createCatalog,defaults} from "../src/model.js";
import jobs from "../src/jobs.json" with {type:"json"};
import report from "../src/report.json" with {type:"json"};

const server=await createServer({
    configFile:false,server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true}
});
after(()=>server.close());
const {JobList,JobRow,JobDetail}=await server.ssrLoadModule("/src/components.jsx");
const catalog=createCatalog({jobs,report});

function render(component,job,filters) {
    return renderToStaticMarkup(createElement(component,{job,filters}));
}

test("職稱欄只標示職稱，與延伸搜尋交疊時仍保留原文，收藏不帶入篩選",()=>{
    const title="約用資訊工程師";
    const job={...catalog.byId.get("197945"),title,label:title,qual:title,duties:title};
    const filters={...defaults,title:" 資訊工程師 ",q:""};
    for(const component of [JobRow,JobDetail]){
        const html=render(component,job,filters);
        assert.deepEqual(html.match(/<mark>.*?<\/mark>/g),["<mark>資訊工程師</mark>"]);
        const extended=render(component,job,{...filters,q:"約用資訊",scope:"work"});
        assert.ok(extended.includes("<mark>約用資訊工程師</mark>"));
    }
    assert.doesNotMatch(renderToStaticMarkup(createElement(JobDetail,{job,filters,from:"saved"})),/<mark>/);
});

test("延伸搜尋的列表及詳情會標示分別符合資格、職稱與工作項目的關鍵字",()=>{
    const filters={...defaults,q:"資訊 研究助理 風險",scope:"work"};
    const [job]=catalog.findResults(filters).visible;
    assert.equal(job.id,"197945");
    for(const component of [JobRow,JobDetail]){
        const html=render(component,job,filters);
        for(const term of ["資訊","研究助理","風險"]){
            assert.ok(html.includes("<mark>"+term+"</mark>"),component.name+" 缺少「"+term+"」");
        }
    }
});

test("比對全形、臺台與長度改變的字元時，列表和詳情標出原文",()=>{
    const qual="具備ＡＢＣ、臺灣…資訊及Cafe\u0301經驗";
    const filters={...defaults,q:"abc 台灣...資訊 café"};
    const sample=createCatalog({jobs:[{...catalog.byId.get("197945"),qual}],report});
    const [job]=sample.findResults(filters).visible;
    assert.ok(job);
    for(const component of [JobRow,JobDetail]){
        const html=render(component,job,filters);
        const marked="具備<mark>ＡＢＣ</mark>、<mark>臺灣…資訊</mark>及<mark>Cafe\u0301</mark>經驗";
        assert.ok(html.includes(marked),component.name+" 標示位置錯誤");
    }
});

test("職稱附註與科別相同時，延伸搜尋仍能在列表看到符合的字詞",()=>{
    const filters={...defaults,q:"食品管理",scope:"work",years:"all"};
    const job=catalog.findResults(filters).visible.find(row=>row.id==="food1013");
    assert.ok(job);
    assert.ok(render(JobRow,job,filters).includes("<mark>食品管理</mark>暨檢驗科"));
});

test("只搜尋資格時，職稱與工作項目維持原文，不重複標示交疊的詞",()=>{
    const filters={...defaults,q:"資訊系統 系統管理 資訊系統"};
    const title="資訊系統管理員";
    const sample=createCatalog({jobs:[{...catalog.byId.get("197945"),qual:"具資訊系統管理經驗",title,duties:title}],report});
    const [job]=sample.findResults(filters).visible;
    assert.ok(job);
    for(const component of [JobRow,JobDetail]){
        const html=render(component,job,filters);
        assert.deepEqual(html.match(/<mark>.*?<\/mark>/g),["<mark>資訊系統管理</mark>"]);
    }
});

test("收藏分頁只顯示本頁，移除末頁最後一筆時自動退回有效頁碼",()=>{
    const jobs=catalog.records.slice(0,26);
    const saved=new Set(jobs.map(job=>job.id));
    function renderPage(rows){
        return renderToStaticMarkup(createElement(JobList,{
            jobs:rows,filters:defaults,saved,savedPage:true,page:2,pageSize:25
        }));
    }
    const last=renderPage(jobs);
    assert.equal(last.match(/class="job-row"/g)?.length,1);
    assert.ok(last.includes('href="#job='+jobs[25].id+'"'));
    assert.ok(last.includes("顯示 26–26 筆，共 26 筆"));
    const remaining=renderPage(jobs.slice(0,25));
    assert.equal(remaining.match(/class="job-row"/g)?.length,25);
    assert.ok(!remaining.includes("收藏職缺分頁"));
});
