"""Produce a verified, compressed snapshot for the independent cloud schedule."""
from datetime import datetime, timezone
import gzip
from http.client import HTTPException
from http.server import BaseHTTPRequestHandler
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET

from scripts.publish_feed import RELAY, recently_published, stamp, validate, validate_root

PUBLISHED = "https://raw.githubusercontent.com/goldshoot0720protonmail/JobSeeking/job-feed/jobs.xml"
LIMIT = 32 * 1024 * 1024


def download(url):
    request = Request(url, headers={"User-Agent": "JobSeeking/1.0 (+https://github.com/goldshoot0720protonmail/JobSeeking)"})
    with urlopen(request, timeout=30) as response:
        data = response.read(LIMIT + 1)
        if response.status != 200 or response.geturl() != url or len(data) > LIMIT:
            raise ValueError("Invalid feed response")
        return data


def snapshot():
    previous_day = ""
    try:
        root = ET.fromstring(download(PUBLISHED))
        timestamp = root.attrib.pop("syncedAt")
        published = datetime.strptime(timestamp, "%Y-%m-%dT%H:%M:%S.%fZ").replace(tzinfo=timezone.utc)
        validate_root(root, "")
        previous_day = root.findtext("ANNOUNCE_DATE")
        now = datetime.now(timezone.utc)
        if published <= now and recently_published(published, now):
            root.set("syncedAt", timestamp)
            return root
    except (OSError, HTTPException, ET.ParseError, KeyError, ValueError):
        # The backup must also work when the GitHub data branch is unreachable.
        pass
    root = validate(download(RELAY), previous_day)
    stamp(root)
    return root


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if "?" in self.path:
            return self.send_error(400)
        try:
            root = snapshot()
            payload = gzip.compress(ET.tostring(root, encoding="utf-8", xml_declaration=True), compresslevel=5)
        except (OSError, HTTPException, ET.ParseError, ValueError):
            return self.send_error(502, "No verified snapshot")
        self.send_response(200)
        self.send_header("Content-Type", "application/gzip")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("X-Feed-Size", str(len(payload)))
        self.send_header("X-Feed-Day", root.findtext("ANNOUNCE_DATE"))
        self.send_header("X-Feed-Synced", root.get("syncedAt"))
        self.send_header("Cache-Control", "public, max-age=0, s-maxage=120")
        self.end_headers()
        self.wfile.write(payload)
