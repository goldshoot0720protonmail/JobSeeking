"""Timing and local bookkeeping for the two Windows backup tasks."""
from contextlib import closing, contextmanager
from datetime import datetime, time, timedelta, timezone
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from time import sleep
import xml.etree.ElementTree as ET
from publish_feed import COOLDOWN, recently_published

TAIPEI = timezone(timedelta(hours=8))
BOOT_DELAY = timedelta(minutes=30)
SLOT_GRACE = timedelta(minutes=1)
FIRST_SLOT = datetime(2026, 12, 11, 13, 15, tzinfo=TAIPEI)


def latest_slot(moment):
    if moment < FIRST_SLOT:
        return None
    return FIRST_SLOT + ((moment - FIRST_SLOT) // COOLDOWN) * COOLDOWN


def catchup_due(first_boot, checked_at, handled_day):
    if first_boot is None:
        return None
    boot = first_boot.astimezone(TAIPEI)
    slot = latest_slot(boot)
    if slot is None or boot.date().isoformat() == handled_day or slot <= checked_at:
        return None
    return boot + BOOT_DELAY


def first_boot_of_latest_boot_day():
    # Kernel-Boot 27 includes both full (0) and Fast Startup (1) boots.
    # Unlike LastBootUpTime, this also observes shutdown with Fast Startup enabled.
    def event(start=None):
        conditions = "Provider[@Name='Microsoft-Windows-Kernel-Boot'] and EventID=27"
        if start:
            stamp = start.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            conditions += f" and TimeCreated[@SystemTime >= '{stamp}']"
        query = f"*[System[{conditions}] and EventData[Data[@Name='BootType']='0' or Data[@Name='BootType']='1']]"
        raw = subprocess.check_output(["wevtutil.exe", "qe", "System", "/q:" + query,
                                       "/rd:" + ("false" if start else "true"), "/c:1", "/f:xml", "/e:Events"],
                                      creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), stderr=sys.stderr)
        node = ET.fromstring(raw).find(".//{*}TimeCreated")
        return datetime.fromisoformat(node.attrib["SystemTime"]).astimezone(TAIPEI) if node is not None else None

    latest = event()
    return event(datetime.combine(latest.date(), time.min, TAIPEI)) if latest else None


def state_path():
    return Path(os.environ["LOCALAPPDATA"], "JobSeeking", "backup-schedule.sqlite3")


@contextmanager
def locked_state(path, now):
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path, timeout=150)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("CREATE TABLE IF NOT EXISTS schedule (id INTEGER PRIMARY KEY, checked_at TEXT NOT NULL, boot_day TEXT, synced_at TEXT)")
        db.execute("INSERT OR IGNORE INTO schedule(id, checked_at) VALUES (1, ?)", (now.isoformat(),))
        yield db


def run_scheduled(mode, synchronize, *, path=None, clock=None, boot_lookup=first_boot_of_latest_boot_day, wait=sleep):
    path = path or state_path()
    clock = clock or (lambda: datetime.now(timezone.utc))
    if mode == "initialize":
        with locked_state(path, clock()):
            return
    if clock() < FIRST_SLOT:
        print(f"Waiting for the first Windows slot at {FIRST_SLOT.isoformat()}.")
        return
    boot = boot_lookup()
    if mode == "startup" and boot is None:
        raise RuntimeError("Windows boot event unavailable")
    while True:
        with locked_state(path, clock()) as db:
            now = clock()
            checked, day, synced = db.execute("SELECT checked_at, boot_day, synced_at FROM schedule WHERE id=1").fetchone()
            last = datetime.fromisoformat(synced) if synced else None
            due = catchup_due(boot, datetime.fromisoformat(checked), day)
            if mode == "startup" and due is None:
                print("No missed slot requiring startup backup.")
                return
            if due and now < due:
                # A delayed calendar trigger can fire before the logon task. Leave
                # the missed slot pending and release the lock before waiting.
                if mode != "startup":
                    return
                wake_at = due
            elif mode == "regular" and last and now < last + COOLDOWN <= now + SLOT_GRACE:
                # The previous download may have finished seconds after the slot.
                # Wait outside SQLite and recheck so the next slot still runs.
                wake_at = last + COOLDOWN
            else:
                if not recently_published(last, now):
                    last = synchronize()
                else:
                    print(f"Using the feed published at {last.isoformat()} (within six hours).")
                if due:
                    day = boot.astimezone(TAIPEI).date().isoformat()
                db.execute("UPDATE schedule SET checked_at=?, boot_day=?, synced_at=? WHERE id=1",
                           (clock().isoformat(), day, last.isoformat()))
                return
        wait(max(0, (wake_at - clock()).total_seconds()))


if __name__ == "__main__":
    # The task installer uses the same four daily boundaries as missed-slot detection.
    for offset in range(4):
        print((FIRST_SLOT + offset * COOLDOWN).isoformat())
