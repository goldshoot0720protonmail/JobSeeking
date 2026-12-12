// Only relay the public DGPA XML. Validation and the GitHub token stay in Actions.
const source = "https://web3.dgpa.gov.tw/WANT03FRONT/AP/WANTF00003.aspx?GETJOB=Y";

export default {
    async scheduled(event, env) {
        if (event.scheduledTime > Date.parse("2026-12-12T08:30:00Z")) return;
        const health = "https://job-seeking-three-puce.vercel.app/api/feed-health";
        const headers = {"x-deployment":env.VERSION.id};
        const current = await fetch(health, {redirect:"manual"});
        if (current.ok && (await current.json()).version === env.VERSION.id) return;
        const response = await this.fetch(new Request("https://example.org/feeds/dgpa.xml"), env);
        await response.body?.cancel();
        await fetch(health, {method:"POST", redirect:"manual",
            headers:{...headers, "x-feed-status":String(response.status)}});
    },
    async fetch(request, env) {
        const url = new URL(request.url);
        if (url.pathname !== "/feeds/dgpa.xml") return env.ASSETS.fetch(request);
        if (request.method !== "GET") return new Response(null, {status:405, headers:{Allow:"GET"}});
        if (url.search) return new Response(null, {status:400});
        try {
            const response = await fetch(source, {
                redirect:"manual",
                signal:AbortSignal.timeout(30000),
                cf:{cacheEverything:true, cacheTtlByStatus:{"200":120, "201-599":-1}}
            });
            if (response.status !== 200) throw Error("DGPA HTTP " + response.status);
            return new Response(response.body, {headers:{
                "Content-Type":"application/xml; charset=utf-8",
                "X-Deployment":env.VERSION?.id ?? "local",
                "Cache-Control":"no-store",
                "X-Content-Type-Options":"nosniff",
                "Content-Security-Policy":"default-src 'none'; sandbox"
            }});
        } catch (error) {
            console.error("DGPA feed unavailable", error.message);
            return new Response("DGPA download failed", {status:502, headers:{"Cache-Control":"no-store"}});
        }
    }
};
