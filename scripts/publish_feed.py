"""Save a validated copy of the public DGPA feed for web clients."""
import argparse
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
import subprocess
import sys
import xml.etree.ElementTree as ET

SOURCE = "https://web3.dgpa.gov.tw/WANT03FRONT/AP/WANTF00003.aspx?GETJOB=Y"
RELAY = "https://jobseeking.goldshoot0720-179.workers.dev/feeds/dgpa.xml"
COOLDOWN = timedelta(hours=6)


def last_publication(path):
    if path.is_file():
        return datetime.fromisoformat(ET.parse(path).getroot().attrib["syncedAt"])
    return None


def recently_published(last, now):
    return last is not None and now - last < COOLDOWN


def check_date(day):
    if not re.fullmatch(r"[0-9]{7}", day):
        raise ValueError("無效的民國日期")
    datetime.strptime(str(int(day[:3]) + 1911) + day[3:], "%Y%m%d")


def validate(data, previous_day):
    return validate_root(ET.fromstring(data), previous_day)


def validate_root(root, previous_day):
    if root.tag != "ROOT" or "syncedAt" in root.attrib:
        raise ValueError("須使用官方原始清單，不可重發已同步的檔案")
    day = root.findtext("ANNOUNCE_DATE", "")
    check_date(day)
    if previous_day > day:
        raise ValueError("來源日期早於已發布的清單")
    ids = set()
    for row in root.findall("ROW"):
        match = re.fullmatch(r"https://web3\.dgpa\.gov\.tw/want03front/ap/wantf00001_1\.aspx\?work_id=([0-9]+)",
                             row.findtext("VIEW_URL", "").strip(), re.IGNORECASE)
        if not match or match[1] in ids or not all(row.findtext(k, "").strip() for k in ("ORG_NAME", "TITLE")):
            raise ValueError("職缺欄位、識別碼或詳情連結異常")
        ids.add(match[1])
        for field in ("DATE_FROM", "DATE_TO"):
            check_date(row.findtext(field, "").strip())
    if not ids:
        raise ValueError("來源清單為空")
    return root


def stamp(root):
    root.set("syncedAt", datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"))


def publish(path, *, cloud=False):
    previous_day = ET.parse(path).findtext("ANNOUNCE_DATE", "") if path.exists() else ""
    for url in ((RELAY, SOURCE) if cloud else (SOURCE,)):
        route = "Cloudflare" if url == RELAY else "DGPA"
        try:
            data = subprocess.check_output(["curl", "--fail", "--silent", "--show-error",
                                            "--connect-timeout", "12", "--max-time", "45",
                                            "--retry", "1", "--max-filesize", "33554432", url],
                                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), stderr=sys.stderr)
            root = validate(data, previous_day)
            break
        except (subprocess.CalledProcessError, ET.ParseError, ValueError) as error:
            print(f"{route}: {error}", file=sys.stderr)
    else:
        raise RuntimeError("所有下載途徑都未取得有效的官方清單，保留上次成功的版本")
    stamp(root)
    temp = path.with_suffix(".tmp")
    ET.ElementTree(root).write(temp, encoding="utf-8", xml_declaration=True)
    temp.replace(path)
    print(f"{route}: {root.findtext('ANNOUNCE_DATE')}, {len(root.findall('ROW'))} jobs, synced at {root.get('syncedAt')}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--skip-if-recent", action="store_true")
    parser.add_argument("--cloud", action="store_true", help="Try the project's regional Worker before direct download.")
    args = parser.parse_args()
    last = last_publication(args.destination) if args.skip_if_recent else None
    if recently_published(last, datetime.now(timezone.utc)):
        print(f"Using the verified feed published at {last.isoformat()} (within six hours).")
    else:
        publish(args.destination, cloud=args.cloud)
