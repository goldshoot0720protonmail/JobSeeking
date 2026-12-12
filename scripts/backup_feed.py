"""Local backup for the JobSeeking feed, run as the signed-in user."""
import argparse
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timezone
import os
from pathlib import Path
import subprocess
import sys
import traceback
from tempfile import TemporaryDirectory

from publish_feed import last_publication, publish, recently_published
from backup_schedule import run_scheduled

REPO = "https://github.com/goldshoot0720protonmail/JobSeeking.git"


def synchronize(git, *, dry_run=False):
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"}
    with TemporaryDirectory(prefix="JobSeeking-feed-") as folder:
        def run(*args):
            return subprocess.check_output([git, *args], cwd=folder, env=env, text=True,
                                           stderr=sys.stderr, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).strip()

        run("clone", "--quiet", "--depth", "1", "--branch", "job-feed", "--single-branch", REPO, ".")
        path = Path(folder, "jobs.xml")
        last = last_publication(path)
        if not dry_run and recently_published(last, datetime.now(timezone.utc)):
            print("Feed was published within six hours:", last.isoformat())
            return last
        publish(path)
        run("add", "--", "jobs.xml")
        run("-c", "user.name=JobSeeking Backup", "-c", "user.email=jobseeking-backup@users.noreply.github.com",
            "commit", "--quiet", "-m", "[skip ci] Publish verified vacancies from the backup sync")
        # Ordinary fast-forward push keeps a concurrent successful cloud update intact.
        push_options = ["--dry-run"] if dry_run else []
        run("push", *push_options, "origin", "HEAD:refs/heads/job-feed")
        return last_publication(path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--git", default="git")
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--schedule", choices=("regular", "startup", "initialize"))
    modes.add_argument("--dry-run", action="store_true", help="Verify a live download and test the push without publishing.")
    args = parser.parse_args()
    if args.schedule or args.dry_run:
        # pythonw has no console. Keep scheduler failures (including Git errors)
        # available after Task Scheduler reports the process exit code.
        log_dir = Path(os.environ["LOCALAPPDATA"], "JobSeeking")
        log_dir.mkdir(parents=True, exist_ok=True)
        with (log_dir / "backup.log").open("a", encoding="utf-8") as log, redirect_stdout(log), redirect_stderr(log):
            print(datetime.now().astimezone().isoformat(), args.schedule or "dry-run", flush=True)
            try:
                if args.dry_run:
                    synchronize(args.git, dry_run=True)
                else:
                    run_scheduled(args.schedule, lambda: synchronize(args.git))
            except Exception:
                traceback.print_exc()
                sys.exit(1)
            print("Completed.")
    else:
        synchronize(args.git)
