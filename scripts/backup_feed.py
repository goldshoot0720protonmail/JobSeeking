"""Windows backup for the JobSeeking feed, run as the signed-in user."""
import argparse
from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET

from publish_feed import publish

REPO = "https://github.com/goldshoot0720protonmail/JobSeeking.git"


def synchronize(git):
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GCM_INTERACTIVE": "never"}
    with TemporaryDirectory(prefix="JobSeeking-feed-") as folder:
        def run(*args):
            return subprocess.check_output([git, *args], cwd=folder, env=env, text=True).strip()

        run("clone", "--quiet", "--depth", "1", "--branch", "job-feed", "--single-branch", REPO, ".")
        path = Path(folder, "jobs.xml")
        last = datetime.fromisoformat(ET.parse(path).getroot().attrib["syncedAt"])
        if (run("log", "-1", "--format=%an") == "github-actions[bot]" and
                datetime.now(timezone.utc) - last < timedelta(hours=5, minutes=45)):
            print("Cloud publication is current:", last.isoformat())
            return
        publish(path)
        run("add", "--", "jobs.xml")
        run("-c", "user.name=JobSeeking Backup", "-c", "user.email=jobseeking-backup@users.noreply.github.com",
            "commit", "--quiet", "-m", "Publish verified vacancies from the backup sync")
        # Ordinary fast-forward push keeps a concurrent successful cloud update intact.
        run("push", "origin", "HEAD:refs/heads/job-feed")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--git", default="git")
    synchronize(parser.parse_args().git)
