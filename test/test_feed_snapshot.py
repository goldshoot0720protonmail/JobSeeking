from datetime import datetime, timedelta, timezone
from unittest import TestCase
from unittest.mock import patch
import xml.etree.ElementTree as ET

from api import feed_snapshot as backup
from test_publish_feed import XML, PREVIOUS


class SnapshotTests(TestCase):
    @patch.object(backup, "urlopen")
    def test_download_identifies_jobseeking_to_the_relay(self, open_url):
        response = open_url.return_value.__enter__.return_value
        response.status = 200
        response.geturl.return_value = backup.RELAY
        response.read.return_value = XML
        self.assertEqual(backup.download(backup.RELAY), XML)
        request = open_url.call_args.args[0]
        self.assertEqual(request.full_url, backup.RELAY)
        self.assertIn("JobSeeking/", request.get_header("User-agent"))

    @patch.object(backup, "download")
    def test_recent_branch_preserves_timestamp_without_a_new_source_request(self, download):
        stamp = (datetime.now(timezone.utc) - timedelta(minutes=15)).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        data = XML.replace(b"<ROOT>", f'<ROOT syncedAt="{stamp}">'.encode())
        download.return_value = data
        self.assertEqual(ET.tostring(backup.snapshot()), data)
        download.assert_called_once_with(backup.PUBLISHED)

    @patch.object(backup, "download")
    def test_stale_or_unavailable_branch_uses_validated_relay(self, download):
        for previous in (TimeoutError(), b"<html/>", PREVIOUS.replace(b"2026-", b"2000-")):
            download.side_effect = [previous, XML]
            root = backup.snapshot()
            self.assertEqual(download.call_args.args[0], backup.RELAY)
            self.assertTrue(root.attrib.pop("syncedAt").endswith("Z"))
            self.assertEqual(ET.tostring(root), XML)

    @patch.object(backup, "download")
    def test_invalid_duplicate_or_older_data_cannot_replace_previous(self, download):
        for data in (XML[:-20], PREVIOUS, XML.replace(b"1151212", b"1151209")):
            download.side_effect = [PREVIOUS.replace(b"2026-", b"2000-"), data]
            with self.assertRaises((ValueError, ET.ParseError)):
                backup.snapshot()
