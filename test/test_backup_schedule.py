import sqlite3
import sys
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from backup_schedule import TAIPEI, first_boot_of_latest_boot_day, latest_slot, run_scheduled
from publish_feed import recently_published


def at(day, hour, minute=0):
    return datetime(2026, 12, day, hour, minute, tzinfo=TAIPEI)


class BackupScheduleTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name, "schedule.sqlite3")
        self.now = at(12, 19, 15)
        self.boot = at(13, 5)
        self.publish = Mock(side_effect=lambda: self.now)
        self.run_task("initialize")

    def run_task(self, mode, wait=None):
        run_scheduled(mode, self.publish, path=self.path, clock=lambda: self.now,
                      boot_lookup=lambda: self.boot, wait=wait or self.fail)

    def test_missed_0115_slot_catches_up_once_at_0530(self):
        self.now = at(13, 5, 5)
        self.run_task("regular")  # Windows automatic replay before the deadline.
        self.publish.assert_not_called()

        def wait(seconds):
            self.assertEqual(seconds, 25 * 60)
            self.now += timedelta(seconds=seconds)

        self.run_task("startup", wait)
        self.assertEqual(self.now, at(13, 5, 30))
        self.run_task("startup")  # A second logon or reboot that day.
        self.now = at(13, 7, 15)
        self.run_task("regular")
        self.publish.assert_called_once()
        self.now = at(13, 13, 15)
        self.run_task("regular")
        self.assertEqual(self.publish.call_count, 2)

    def test_first_slot_and_following_six_hour_boundaries(self):
        self.now = at(11, 13, 14)
        self.boot = at(11, 7)
        self.assertIsNone(latest_slot(self.now))
        self.run_task("startup")
        self.run_task("regular")
        self.publish.assert_not_called()
        slots = [at(11, 13, 15), at(11, 19, 15), at(12, 1, 15), at(12, 7, 15), at(12, 13, 15)]
        for slot in slots:
            self.assertEqual(latest_slot(slot), slot)
            self.assertEqual(latest_slot(slot + timedelta(hours=6, seconds=-1)), slot)
            self.now = slot
            self.run_task("regular")
        self.assertEqual(self.publish.call_count, len(slots))

    def test_no_slot_missed_no_startup_backup(self):
        self.boot = at(13, 0, 50)
        self.now = at(13, 1, 20)
        self.run_task("startup")
        self.publish.assert_not_called()

    def test_late_login_and_cross_midnight(self):
        self.boot = at(12, 5)
        self.now = at(13, 18)
        self.run_task("regular")
        self.boot = at(13, 21, 55)
        self.now = at(14, 0)
        self.run_task("startup")
        self.assertEqual(self.publish.call_count, 2)
        self.assertFalse(recently_published(at(13, 18), self.now))
        self.assertTrue(recently_published(at(13, 18), self.now-timedelta(microseconds=1)))

    def test_cloud_success_not_check_time_starts_cooldown(self):
        self.now = at(13, 5, 30)
        self.publish.side_effect = lambda: at(13, 4)
        self.run_task("startup")
        self.now = at(13, 7, 15)
        self.run_task("regular")
        self.publish.assert_called_once()
        self.now = at(13, 10)
        self.run_task("regular")
        self.assertEqual(self.publish.call_count, 2)

    def test_failed_catchup_can_retry(self):
        self.now = at(13, 5, 31)
        self.publish.side_effect = OSError("network unavailable")
        with self.assertRaises(OSError):
            self.run_task("startup")
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute("SELECT boot_day, synced_at FROM schedule").fetchone(), (None, None))
        self.publish.side_effect = lambda: self.now
        self.run_task("startup")
        self.run_task("regular")
        self.assertEqual(self.publish.call_count, 2)

    def test_regular_slot_waits_for_previous_download_seconds(self):
        self.now = at(13, 7, 15) + timedelta(seconds=4)
        self.run_task("regular")
        self.now = at(13, 13, 15)

        def wait(seconds):
            self.assertEqual(seconds, 4)
            self.now += timedelta(seconds=seconds)

        self.run_task("regular", wait)
        self.assertEqual(self.publish.call_count, 2)
        self.assertEqual(self.now, at(13, 13, 15) + timedelta(seconds=4))

    def test_second_boot_still_uses_first_boot_of_that_taiwan_day(self):
        def event(stamp):
            return f"<Events><Event><System><TimeCreated SystemTime='{stamp}'/></System></Event></Events>".encode()
        with patch("backup_schedule.subprocess.check_output", side_effect=[
                event("2026-12-10T07:00:00Z"), event("2026-12-09T23:00:00Z")]) as calls:
            self.assertEqual(first_boot_of_latest_boot_day(), at(10, 7))
        self.assertIn("/rd:false", calls.call_args_list[1].args[0])
        self.assertIn("2026-12-09T16:00:00Z", " ".join(calls.call_args_list[1].args[0]))
