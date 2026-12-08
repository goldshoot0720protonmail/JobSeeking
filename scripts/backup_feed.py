"""Windows backup for the JobSeeking feed, run as the signed-in user."""
import argparse
from datetime import datetime, timezone
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from publish_feed import last_publication, publish, recently_published
from backup_schedule import run_scheduled

REPO = "https://github.com/goldshoot0720protonmail/JobSeeking.git"


def synchronize(git):
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"}
    with TemporaryDirectory(prefix="JobSeeking-feed-") as folder:
        def run(*args):
            return subprocess.check_output([git, *args], cwd=folder, env=env, text=True).strip()

        run("clone", "--quiet", "--depth", "1", "--branch", "job-feed", "--single-branch", REPO, ".")
        path = Path(folder, "jobs.xml")
        last = last_publication(path)
        if recently_published(last, datetime.now(timezone.utc)):
            print("Feed was published within six hours:", last.isoformat())
            return last
        publish(path)
        run("add", "--", "jobs.xml")
        run("-c", "user.name=JobSeeking Backup", "-c", "user.email=jobseeking-backup@users.noreply.github.com",
            "commit", "--quiet", "-m", "Publish verified vacancies from the backup sync")
        # Ordinary fast-forward push keeps a concurrent successful cloud update intact.
        run("push", "origin", "HEAD:refs/heads/job-feed")
        return last_publication(path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--git", default="git")
    parser.add_argument("--schedule", choices=("regular", "startup", "initialize"))
    args = parser.parse_args()
    if args.schedule:
        run_scheduled(args.schedule, lambda: synchronize(args.git))
    else:
        synchronize(args.git)
