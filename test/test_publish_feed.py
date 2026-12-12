from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import publish_feed as feed


ROW = b"""<ROW><VIEW_URL>https://web3.dgpa.gov.tw/want03front/ap/wantf00001_1.aspx?work_id=123</VIEW_URL>
<ORG_NAME>Agency</ORG_NAME><TITLE>Assistant</TITLE><DATE_FROM>1151201</DATE_FROM>
<DATE_TO>1151228</DATE_TO><NUMBER_OF>5</NUMBER_OF><RESERVE_NUM>10</RESERVE_NUM></ROW>"""
XML = b"<ROOT><ANNOUNCE_DATE>1151212</ANNOUNCE_DATE>" + ROW + b"</ROOT>"
PREVIOUS = XML.replace(b"<ROOT>", b'<ROOT syncedAt="2026-12-10T08:44:29.042Z">').replace(b"1151212", b"1151210")


class FeedTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name, "jobs.xml")
        self.path.write_bytes(PREVIOUS)

    @patch("publish_feed.subprocess.check_output")
    def test_runner_timeout_uses_a_second_route_and_preserves_the_official_rows(self, download):
        download.side_effect = [subprocess.CalledProcessError(28, "curl"), XML]
        feed.publish(self.path, cloud=True)
        urls = [call.args[0][-1] for call in download.call_args_list]
        self.assertEqual(set(urls), {feed.SOURCE, feed.RELAY})
        self.assertNotEqual(urls[0], urls[1])
        root = ET.parse(self.path).getroot()
        self.assertEqual(root.findtext("ANNOUNCE_DATE"), "1151212")
        self.assertNotEqual(root.get("syncedAt"), "2026-12-10T08:44:29.042Z")
        self.assertEqual(ET.tostring(root.find("ROW")), ROW)

    @patch("publish_feed.subprocess.check_output")
    def test_local_backups_keep_using_dgpa_directly(self, download):
        download.return_value = XML
        feed.publish(self.path)
        self.assertEqual(download.call_args.args[0][-1], feed.SOURCE)
        download.assert_called_once()

    @patch("publish_feed.subprocess.check_output")
    def test_bad_route_and_timeout_leave_last_success_untouched(self, download):
        for bad in (b"<html>Unavailable</html>", XML[:-20], PREVIOUS,
                    XML.replace(b"1151212", b"1151209"), XML.replace(ROW, ROW * 2),
                    XML.replace(b"1151228", b"1151330"), XML.replace(b"web3.dgpa.gov.tw", b"example.org")):
            with self.subTest(sample=bad[:60]):
                download.side_effect = [bad, subprocess.CalledProcessError(28, "curl")]
                with self.assertRaises(RuntimeError):
                    feed.publish(self.path, cloud=True)
                self.assertEqual(self.path.read_bytes(), PREVIOUS)
