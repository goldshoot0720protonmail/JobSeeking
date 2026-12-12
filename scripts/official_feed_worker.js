// The Worker has no GitHub credentials. Only its scheduled handler writes KV.
const source = "https://web3.dgpa.gov.tw/WANT03FRONT/AP/WANTF00003.aspx?GETJOB=Y";
const snapshot = "https://job-seeking-three-puce.vercel.app/api/feed_snapshot";
const backup = "jobs.xml.gz";
const sixHours = 6 * 60 * 60 * 1000;
const xmlHeaders = {
    "Content-Type":"application/xml; charset=utf-8",
    "X-Content-Type-Options":"nosniff",
    "Content-Security-Policy":"default-src 'none'; sandbox"
};

export default {
    async scheduled(event, env) {
        const {keys} = await env.FEED.list({prefix:backup, limit:1});
        const previous = keys[0]?.metadata;
        if (previous && event.scheduledTime - Date.parse(previous.syncedAt) < sixHours) return;

        // Vercel validates both sources with the same Python code as Actions.
        const response = await fetch(snapshot, {redirect:"manual", signal:AbortSignal.timeout(90000)});
        const day = response.headers.get("x-feed-day");
        const syncedAt = response.headers.get("x-feed-synced");
        const timestamp = Date.parse(syncedAt);
        const size = Number(response.headers.get("x-feed-size"));
        if (response.status !== 200 || response.headers.get("content-type")?.split(";")[0] !== "application/gzip" ||
            !/^\d{7}$/.test(day) || !Number.isFinite(timestamp) || timestamp > Date.now() + 60000 ||
            !Number.isInteger(size) || size <= 0 || size > 25 * 1024 * 1024 ||
            (previous && (day < previous.day || timestamp <= Date.parse(previous.syncedAt)))) {
            throw Error("Backup snapshot unavailable or older than the last success");
        }
        const data = new Uint8Array(await response.arrayBuffer());
        if (data.byteLength !== size || data[0] !== 0x1f || data[1] !== 0x8b || data[2] !== 8)
            throw Error("Incomplete backup snapshot");
        await env.FEED.put(backup, data, {metadata:{day, syncedAt}});
    },
    async fetch(request, env) {
        const url = new URL(request.url);
        const isBackup = url.pathname === "/feeds/backup.xml";
        if (!isBackup && url.pathname !== "/feeds/dgpa.xml") return env.ASSETS.fetch(request);
        if (request.method !== "GET") return new Response(null, {status:405, headers:{Allow:"GET"}});
        if (url.search) return new Response(null, {status:400});
        if (isBackup) {
            const body = await env.FEED.get(backup, "stream");
            if (!body) return new Response(null, {status:503, headers:{"Cache-Control":"no-store"}});
            return new Response(body, {encodeBody:"manual", headers:{
                ...xmlHeaders, "Content-Encoding":"gzip", "Access-Control-Allow-Origin":"*",
                "Cache-Control":"public, max-age=60"
            }});
        }
        try {
            const response = await fetch(source, {
                redirect:"manual",
                signal:AbortSignal.timeout(30000),
                cf:{cacheEverything:true, cacheTtlByStatus:{"200":120, "201-599":-1}}
            });
            if (response.status !== 200) throw Error("DGPA HTTP " + response.status);
            return new Response(response.body, {headers:{...xmlHeaders, "Cache-Control":"no-store"}});
        } catch (error) {
            console.error("DGPA feed unavailable", error.message);
            return new Response("DGPA download failed", {status:502, headers:{"Cache-Control":"no-store"}});
        }
    }
};
