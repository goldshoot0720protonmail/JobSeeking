// Only relay the public DGPA XML. Validation and the GitHub token stay in Actions.
const source = "https://web3.dgpa.gov.tw/WANT03FRONT/AP/WANTF00003.aspx?GETJOB=Y";

export default {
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
