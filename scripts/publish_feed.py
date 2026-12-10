"""Save a validated copy of the public DGPA feed for web clients."""
import argparse
from datetime import datetime, timedelta, timezone
from pathlib import Path
import subprocess
import sys
import xml.etree.ElementTree as ET

SOURCE = "https://web3.dgpa.gov.tw/WANT03FRONT/AP/WANTF00003.aspx?GETJOB=Y"
COOLDOWN = timedelta(hours=6)


def last_publication(path):
    if path.is_file():
        return datetime.fromisoformat(ET.parse(path).getroot().attrib["syncedAt"])
    return None


def recently_published(last, now):
    return last is not None and now - last < COOLDOWN

def publish(path):
    data = subprocess.check_output(["curl", "--fail", "--silent", "--show-error",
                                    "--connect-timeout", "12", "--max-time", "45", "--retry", "1", SOURCE],
                                   creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), stderr=sys.stderr)
    root = ET.fromstring(data)
    day = root.findtext("ANNOUNCE_DATE", "")
    if len(day) != 7 or not day.isdecimal():
        raise ValueError("無效的公告日期")
    datetime.strptime(str(int(day[:3])+1911)+day[3:], "%Y%m%d")
    rows = root.findall("ROW")
    keys = {row.findtext("VIEW_URL") for row in rows}
    if (root.tag != "ROOT" or not rows or len(keys) != len(rows) or
            any(not row.findtext(k) for row in rows for k in ("VIEW_URL", "ORG_NAME", "TITLE", "DATE_FROM", "DATE_TO"))):
        raise ValueError("來源清單不完整")
    if path.exists() and ET.parse(path).findtext("ANNOUNCE_DATE", "") > day:
        raise ValueError("來源日期早於已發布的清單")
    root.set("syncedAt", datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"))
    temp = path.with_suffix(".tmp")
    ET.ElementTree(root).write(temp, encoding="utf-8", xml_declaration=True)
    temp.replace(path)
    print(f"{day}: {len(rows)} jobs, synced at {root.get('syncedAt')}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--skip-if-recent", action="store_true")
    args = parser.parse_args()
    last = last_publication(args.destination) if args.skip_if_recent else None
    if recently_published(last, datetime.now(timezone.utc)):
        print(f"Using the verified feed published at {last.isoformat()} (within six hours).")
    else:
        publish(args.destination)
