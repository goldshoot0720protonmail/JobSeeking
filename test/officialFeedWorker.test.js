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
