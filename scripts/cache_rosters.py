"""Cache official roster attachments from the bureau's indexed notices."""
import argparse
from hashlib import sha256
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import ssl
from tempfile import NamedTemporaryFile
from time import sleep
from urllib.parse import unquote, urljoin, urlsplit
from urllib.request import build_opener, HTTPSHandler, HTTPRedirectHandler

import pymupdf

ROOT = Path(__file__).resolve().parent.parent
HOSTS = {"ws.tycg.gov.tw", "dph.tycg.gov.tw", "www.tycg.gov.tw"}
PHASE = {"面試": "interview", "錄取": "result"}

def official(url):
    parts = urlsplit(url)
    return parts.scheme == "https" and parts.hostname in HOSTS and not parts.username and not parts.password and parts.port in (None, 443)

class OfficialRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not official(newurl):
            raise ValueError("公告導向非市府網址")
        return super().redirect_request(req, fp, code, msg, headers, newurl)

class Attachments(HTMLParser):
    def __init__(self, url):
        super().__init__()
        self.url = url
        self.files = []
        self.anchor = None
    def handle_starttag(self, tag, attrs):
        if tag != "a": return
        a = dict(attrs)
        url = urljoin(self.url, a.get("href") or "")
        self.anchor = (url, [a.get("data-name") or "", a.get("title") or ""])
    def handle_data(self, data):
        if self.anchor: self.anchor[1].append(data)
    def handle_endtag(self, tag):
        if tag != "a" or self.anchor is None: return
        url, labels = self.anchor
        self.anchor = None
        path = unquote(urlsplit(url).path)
        name = " ".join(filter(None, labels)).strip() or path.rsplit("/",1)[-1]
        if official(url) and (re.search(r"\.pdf\b", name+" "+path, re.I) or
                              ("download.ashx" in path.lower() and re.search("名單|附件|結果", name))):
            self.files.append({"name": name, "url": url})

def write_atomic(path, data):
    with NamedTemporaryFile(dir=path.parent, delete=False) as f:
        name = Path(f.name)
        try: f.write(data)
        except BaseException:
            f.close()
            name.unlink(missing_ok=True)
            raise
    try: os.replace(name, path)
    finally: name.unlink(missing_ok=True)

def store_pdf(folder, notice, stage, source, data, jobs, whole, verify_text=False):
    if not data.lstrip().startswith(b"%PDF-"):
        raise ValueError("回應不是 PDF")
    with pymupdf.open(stream=data,filetype="pdf") as doc:
        if doc.needs_pass or not doc.page_count: raise ValueError("無法閱讀名單 PDF")
        doc[0].get_displaylist()
        if verify_text:
            content = re.sub(r"\s+", "", "".join(p.get_text() for p in doc))
            marker = r"面試名單|初審合格名單|參加面試" if stage=="interview" else r"錄取名單|正取名單|備取名單|甄選結果"
            if not re.search(marker, content) or not re.search(r"[\u3400-\u9fff][○Ｏ〇Oo＊*][\u3400-\u9fff]|從缺", content):
                raise ValueError("附件內文不足以確認名單")
    digest = sha256(data).hexdigest()
    date_label = notice["date"] or "日期未載"
    stem = f"{date_label}-{notice['phase']}-{notice['id']}-{digest[:12]}"
    filename = stem + ".pdf"
    meta = dict(kind="official", notice=notice["id"], stage=stage, sourceUrl=source,
                published=notice["date"], title=notice["title"], file=filename,
                sha256=digest, jobs=sorted(set(jobs)), wholeNotice=whole)
    write_atomic(folder/filename, data)
    record_key = sha256(source.encode()).hexdigest()[:16]
    write_atomic(folder/f"{notice['id']}-{stage}-{record_key}.json", json.dumps(meta,ensure_ascii=False,indent=2).encode())
    return filename

def candidates(notice, jobs, files):
    stage = PHASE[notice["phase"]]
    linked = [j for j in jobs if j.get("org")=="桃園市政府衛生局" and j.get("selection",{}).get(stage+"Url")==notice["url"]]
    explicit = {}
    for job in linked:
        url = job["selection"].get(stage+"Pdf")
        if url and official(url): explicit.setdefault(url,[]).append(job["id"])
    marker = r"(面試|初審|甄試)" if stage=="interview" else r"(錄取|正備取|甄選結果)"
    possible = {f["url"]:f["name"] for f in files if official(f["url"]) and
                not re.search(r"簡章|報名表|履歷|注意事項|位置圖|委託書",f["name"])}
    labeled = {url for url,name in possible.items() if re.search(marker,name) and re.search(r"名單|結果|合格人員|正備取",name)}
    for url in sorted(set(explicit)|set(possible)):
        # An announcement can list several jobs. Attribute its one generic roster
        # to the full notice; a file named for one role needs an explicit job match.
        label = possible.get(url,"").split(".pdf")[0].strip()
        whole = len(possible)==1 and bool(re.fullmatch(r"(附件\d*[：:、.\s-]*)?(面試|參加面試|初審合格|錄取|正備取)(人員)?名單",label))
        yield url, explicit.get(url,[]), whole, url not in explicit and url not in labeled

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scan-pages",action="store_true",help="亦檢查面試與錄取公告頁面的附件")
    args = parser.parse_args()
    folder=ROOT/"名單"
    folder.mkdir(exist_ok=True)
    jobs=json.loads((ROOT/"src/jobs.json").read_text(encoding="utf8"))
    notices=json.loads((ROOT/"src/bureau-notices.json").read_text(encoding="utf8"))
    context=ssl.create_default_context()
    # Accept legacy public CA chains while retaining hostname and certificate verification.
    context.verify_flags &= ~getattr(ssl,"VERIFY_X509_STRICT",0)
    http=build_opener(HTTPSHandler(context=context),OfficialRedirect())
    count=0
    failures=0
    # A verified job-level attachment can exist without a separate bulletin URL.
    notice_urls={n["url"] for n in notices if n["phase"] in PHASE}
    for job in jobs:
        if job.get("org")!="桃園市政府衛生局": continue
        for phase,stage in PHASE.items():
            selection=job.get("selection",{})
            url=selection.get(stage+"Pdf","")
            if not official(url) or selection.get(stage+"Url") in notice_urls: continue
            published=selection.get("resultDate","").replace("/","-") if stage=="result" else ""
            if not re.fullmatch(r"\d{4}-\d\d-\d\d",published): published=""
            notice=dict(id="job-"+job["id"],date=published,phase=phase,title=job["title"])
            try:
                with http.open(url,timeout=30) as response: data=response.read()
                print(store_pdf(folder,notice,stage,url,data,[job["id"]],False))
                count+=1
            except (OSError,RuntimeError,ValueError) as e:
                failures+=1
                print(job["id"],"附件無法儲存",str(e).splitlines()[0])
    for n in notices:
        if n["phase"] not in PHASE or not official(n["url"]): continue
        files=list(n.get("files",[]))
        if args.scan_pages:
            try:
                with http.open(n["url"],timeout=10) as response:
                    page=response.read().decode("utf8","replace")
                links=Attachments(n["url"])
                if n["title"] not in page: raise ValueError("無法確認公告標題")
                links.feed(page)
                files.extend(links.files)
            except (OSError,ValueError) as e:
                failures+=1
                print(n["id"],"公告無法核對",str(e).splitlines()[0])
            sleep(.25)
        for url,matched,whole,verify_text in candidates(n,jobs,files):
            try:
                with http.open(url,timeout=30) as response: data=response.read()
                print(store_pdf(folder,n,PHASE[n["phase"]],url,data,matched,whole,verify_text))
                count+=1
            except (OSError,RuntimeError,ValueError) as e:
                failures+=1
                print(n["id"],"附件無法儲存",str(e).splitlines()[0])
    print(f"已核對並儲存 {count} 份官方 PDF，{failures} 次來源未能核對。")

if __name__=="__main__": main()
