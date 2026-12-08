"""Save a validated copy of the public DGPA feed for web clients."""
import argparse
from datetime import datetime, timezone
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

SOURCE = "https://web3.dgpa.gov.tw/WANT03FRONT/AP/WANTF00003.aspx?GETJOB=Y"

def publish(path):
    data = subprocess.check_output(["curl", "--fail", "--silent", "--show-error",
                                    "--max-time", "45", "--retry", "1", SOURCE])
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
    publish(parser.parse_args().destination)
