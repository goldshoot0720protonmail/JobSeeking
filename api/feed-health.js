// Temporary connectivity check between the project's two deployments.
let observation;
export default function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    if (Date.now() > Date.parse("2026-12-12T08:30:00Z")) return res.writeHead(410).end();
    if (req.method === "POST") {
        const version = req.headers["x-deployment"];
        const zone = req.headers["x-public-host"] || req.headers["cf-worker"] || "";
        const status = req.headers["x-feed-status"];
        if (!/^[a-f0-9-]{36}$/.test(version) || !/^(200|502|unavailable|unconfirmed)$/.test(status)) return res.writeHead(400).end();
        if (observation?.zone && !zone) return res.writeHead(204).end();
        observation = {version, status, zone:/^([a-z0-9-]+\.)*workers\.dev$/.test(zone) ? zone : null};
        return res.writeHead(204).end();
    }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(observation || {}));
}
