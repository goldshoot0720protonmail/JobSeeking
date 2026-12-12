import {gzipSync} from "node:zlib";

const source = "https://web3.dgpa.gov.tw/WANT03FRONT/AP/WANTF00003.aspx?GETJOB=Y";

// GitHub Actions validates the XML and publishes it only after a successful download.
export default async function handler(req, res) {
    if (req.method !== "GET") return res.writeHead(405, {Allow:"GET"}).end();
    if (req.url.includes("?")) return res.writeHead(400).end();
    try {
        const response = await fetch(source, {redirect:"error", signal:AbortSignal.timeout(18000)});
        if (!response.ok) throw Error("DGPA unavailable");
        const xml = Buffer.from(await response.arrayBuffer());
        if (!xml.subarray(0,512).includes("<ROOT>")) throw Error("Missing DGPA root");
        // A normal feed exceeds the function response limit before compression.
        const data = gzipSync(xml);
        res.writeHead(200, {
            "Content-Type":"application/gzip",
            "Vercel-CDN-Cache-Control":"max-age=120",
            "Cache-Control":"no-store"
        });
        res.end(data);
    } catch {
        res.writeHead(502, {"Cache-Control":"no-store"}).end("DGPA download failed");
    }
}
