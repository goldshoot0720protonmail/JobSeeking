// Temporary public routing check. Use the deployment service only on the production build.
async function checkDeployment() {
    if (process.env.WORKERS_CI_BRANCH !== "main" || Date.now() > Date.parse("2026-12-12T08:30:00Z")) return;
    const id = process.env.CLOUDFLARE_ACCOUNT_ID;
    let host = "";
    if (id && process.env.CLOUDFLARE_API_TOKEN) {
        const url = `https://api.cloudflare.com/client/v4/accounts/${id}/workers/subdomain`;
        const result = await fetch(url, {
            redirect:"error", signal:AbortSignal.timeout(5000),
            headers:{Authorization:`Bearer ${process.env.CLOUDFLARE_API_TOKEN}`}
        }).then(r => r.json()).catch(()=>null);
        const slug = result?.result?.subdomain;
        if (slug && /^[a-z0-9-]{1,63}$/.test(slug)) host = `jobseeking.${slug}.workers.dev`;
    }
    // Report only the public hostname and the previously published Worker version.
    const headers = {
        "x-deployment":"8a1363d4-598f-447c-8970-5cec24de5717",
        "x-public-host":host,
        "x-feed-status":host ? "unconfirmed" : "unavailable"
    };
    await fetch("https://job-seeking-three-puce.vercel.app/api/feed-health", {
        method:"POST", redirect:"error", headers, signal:AbortSignal.timeout(5000)
    });
}
await checkDeployment().catch(()=>console.warn("Worker routing check unavailable"));
