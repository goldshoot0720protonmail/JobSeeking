import bureauHandler from "./api/bureau-notices.js";
import {defineConfig} from "vite";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import routes from "./vercel.json" with {type:"json"};

const feed=routes.rewrites[0];
const endpoint=new URL("https://web3.dgpa.gov.tw/WANT03FRONT/AP/WANTF00003.aspx?GETJOB=Y");
function serveNotices(server){
    server.middlewares.use("/api/bureau-notices",bureauHandler);
}
export default defineConfig({
    plugins:[{name:"bureau-notices",configureServer:serveNotices,configurePreviewServer:serveNotices}],
    define:{__CATALOG_VERSION__:JSON.stringify(createHash("sha256").update(readFileSync(new URL("./src/jobs.json",import.meta.url)))
        .update(readFileSync(new URL("./src/report.json",import.meta.url))).digest("hex"))},
    server:{proxy:{[feed.source]:{
        target:endpoint.origin,changeOrigin:true,rewrite:()=>endpoint.pathname+endpoint.search
    }}}
});
