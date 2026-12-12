import {writeFile} from "node:fs/promises";
import {build} from "vite";

// 單檔版將清單、圖示與本機附件一併嵌入，避免 file: 頁面讀取其他檔案。
const {output} = await build({
    build:{write:false,assetsInlineLimit:()=>true,cssCodeSplit:false}
});
const html = output.find(file=>file.fileName==="index.html");
const script = output.find(file=>file.type==="chunk" && file.isEntry);
const css = output.find(file=>file.fileName.endsWith(".css"));
if(!html || !css || !script) throw Error("離線版仍有外部資源，請確認建置產物");

let page = html.source
    .replace(/<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/,()=>`<script type="module">${script.code.replace(/<\/script/gi,"<\\/script")}</script>`)
    .replace(/<link\b[^>]*rel="stylesheet"[^>]*>/,()=>`<style>${css.source}</style>`);
if(!page.includes('<script type="module">') || !page.includes("<style>")) throw Error("無法嵌入離線版程式與樣式");
for(const asset of output) {
    if(asset===html || asset===script || asset===css) continue;
    const mime=asset.fileName.endsWith(".svg") ? "image/svg+xml" : asset.fileName.endsWith(".png") ? "image/png" : null;
    if(!mime) throw Error("離線版不支援外部資源 "+asset.fileName);
    page=page.replaceAll("/"+asset.fileName,"data:"+mime+";base64,"+Buffer.from(asset.source).toString("base64"));
}
await writeFile("公部門職缺查詢.html",page);
