import test from "node:test";
import assert from "node:assert/strict";
import worker from "../scripts/official_feed_worker.js";

const endpoint = "https://example.org/feeds/dgpa.xml";

test("雲端轉送只讀官方 XML，不將來訪者的查詢參數或標頭送往來源", async t => {
    const xml = "<ROOT><ANNOUNCE_DATE>1151212</ANNOUNCE_DATE></ROOT>";
    const request = t.mock.method(globalThis, "fetch", async () => new Response(xml));
    const result = await worker.fetch(new Request(endpoint, {headers:{"X-Test":"local"}}), {});
    assert.equal(await result.text(), xml);
    assert.equal(result.status, 200);
    assert.match(result.headers.get("content-type"), /^application\/xml/);
    const [url, options] = request.mock.calls[0].arguments;
    assert.equal(url, "https://web3.dgpa.gov.tw/WANT03FRONT/AP/WANTF00003.aspx?GETJOB=Y");
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers, undefined);
    assert.equal((await worker.fetch(new Request(endpoint+"?url=other"), {})).status, 400);
    assert.equal((await worker.fetch(new Request(endpoint, {method:"POST"}), {})).status, 405);
    assert.equal(request.mock.callCount(), 1);
});

test("官方逾時或回傳轉址時回報失敗，原有清單路徑仍交由網站處理", async t => {
    t.mock.method(console, "error", () => {});
    const request = t.mock.method(globalThis, "fetch", async () => {throw new Error("timeout");});
    assert.equal((await worker.fetch(new Request(endpoint), {})).status, 502);
    request.mock.mockImplementation(async () => new Response(null, {status:302}));
    assert.equal((await worker.fetch(new Request(endpoint), {})).status, 502);
    const env = {ASSETS:{fetch:req => Response.json(new URL(req.url).pathname)}};
    const original = await worker.fetch(new Request("https://example.org/feeds/official-jobs.xml"), env);
    assert.equal(await original.json(), "/feeds/official-jobs.xml");
    assert.equal(request.mock.callCount(), 2);
});

test("獨立排程只在到期時寫入已驗證的完整快照，公開網址只讀", async t => {
    const syncedAt="2026-12-12T08:20:52.645Z";
    const time=Date.parse(syncedAt);
    t.mock.method(Date,"now",()=>time);
    const data=Uint8Array.from([31,139,8,0]);
    const headers={"Content-Type":"application/gzip","X-Feed-Size":"4","X-Feed-Day":"1151212","X-Feed-Synced":syncedAt};
    const download=t.mock.method(globalThis,"fetch",async()=>new Response(data,{headers}));
    let saved;
    const env={FEED:{
        list:async()=>({keys:saved?[saved]:[]}),
        get:async key=>saved?.key===key?saved.bytes:null,
        put:async(key,bytes,{metadata})=>{saved={key,bytes,metadata};}
    }};
    const url="https://example.org/feeds/backup.xml";
    assert.equal((await worker.fetch(new Request(url),env)).status,503);
    assert.equal((await worker.fetch(new Request(url,{method:"POST"}),env)).status,405);
    assert.equal(download.mock.callCount(),0);
    await worker.scheduled({scheduledTime:time},env);
    const original=saved;
    assert.deepEqual(saved.metadata,{day:"1151212",syncedAt});
    const response=await worker.fetch(new Request(url),env);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()),data);
    assert.equal(response.headers.get("Content-Encoding"),"gzip");
    assert.equal(response.headers.get("Access-Control-Allow-Origin"),"*");
    const due=time+6*3600000;
    await worker.scheduled({scheduledTime:due-1},env);
    assert.equal(download.mock.callCount(),1);
    for(const changes of [
        {"X-Feed-Size":"40"}, {"X-Feed-Day":"1151211"}, {"X-Feed-Synced":syncedAt},
        {"X-Feed-Synced":"bad"}, {"Content-Type":"text/html"}
    ]){
        download.mock.mockImplementation(async()=>new Response(data,{headers:{
            ...headers,"X-Feed-Synced":new Date(time+1000).toISOString(),...changes
        }}));
        await assert.rejects(worker.scheduled({scheduledTime:due},env));
        assert.equal(saved,original);
    }
    download.mock.mockImplementation(async()=>new Response(null,{status:502}));
    await assert.rejects(worker.scheduled({scheduledTime:due},env));
    assert.equal(saved,original);
});
