import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import auto_commit as task


class AutoCommitTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(temp.name)
        urls = {name: str(Path.cwd() / name) for name in ("origin", "sync")}
        self.enterContext(patch.object(task, "REMOTES", urls))
        self.validate = self.enterContext(patch.object(task, "validate"))
        for url in urls.values():
            task.git("init", "-q", "--bare", "-b", "main", url)
        task.git("init", "-q", "-b", "main", "project")
        os.chdir("project")
        task.git("config", "user.name", "Test")
        task.git("config", "user.email", "test@example.org")
        for name, url in urls.items():
            task.git("remote", "add", name, url)
        self.stage("file.txt", "base")
        task.git("commit", "-qm", "primary")
        self.primary = task.value("rev-parse", "HEAD")
        task.git("push", "-q", "origin", "HEAD:main")
        self.secondary = self.seed_sync("base")
        self.stage("file.txt", "reviewed")

    def stage(self, path, content):
        Path(path).write_text(content, encoding="utf-8")
        task.git("add", "--", path)

    def seed_sync(self, content, parent=None):
        # Give the other history its own file and, optionally, a conflicting edit.
        index = Path.cwd().parent / "index"
        task.git("read-tree", "HEAD", index=index)
        for name, text in [("local.txt", "sync only"), ("file.txt", content)]:
            blob = task.value("hash-object", "-w", "--stdin", data=text.encode())
            task.git("update-index", "--add", "--cacheinfo", "100644", blob, name, index=index)
        tree = task.value("write-tree", index=index)
        parents = ["-p", parent] if parent else []
        sha = task.value("commit-tree", tree, *parents, "-m", "secondary")
        task.git("push", "-q", "sync", sha + ":refs/heads/main")
        return sha

    def assert_unchanged(self):
        self.assertEqual(task.value("rev-parse", "HEAD"), self.primary)
        self.assertEqual(task.remote_tip("origin"), self.primary)
        self.assertEqual(task.remote_tip("sync"), self.secondary)
        self.assertEqual(task.value("show", ":file.txt"), "reviewed")

    def test_preserves_both_histories_and_unstaged_work(self):
        Path("file.txt").write_text("in progress", encoding="utf-8")
        task.publish("update", ["file.txt"])
        for name, base in [("origin", self.primary), ("sync", self.secondary)]:
            tip = task.remote_tip(name)
            self.assertEqual(task.value("rev-parse", tip + "^"), base)
            self.assertEqual(task.value("show", tip + ":file.txt"), "reviewed")
        self.assertEqual(task.value("show", "sync/main:local.txt"), "sync only")
        self.assertEqual(Path("file.txt").read_text(encoding="utf-8"), "in progress")
        self.assertEqual(self.validate.call_count, 2)

    def test_conflict_does_not_touch_working_index_or_push(self):
        self.secondary = self.seed_sync("edited independently", self.secondary)
        with self.assertRaises(subprocess.CalledProcessError):
            task.publish("update", ["file.txt"])
        self.assert_unchanged()
        self.validate.assert_not_called()

    def test_failed_second_validation_blocks_both_pushes(self):
        self.validate.side_effect = [None, subprocess.CalledProcessError(1, "npm test")]
        with self.assertRaises(subprocess.CalledProcessError):
            task.publish("update", ["file.txt"])
        self.assert_unchanged()

    def test_extra_staged_file_and_credentials_block_submission(self):
        self.stage(".env.local", "private")
        for paths in [["file.txt"], ["file.txt", ".env.local"]]:
            with self.assertRaises(RuntimeError):
                task.publish("update", paths)
        self.assert_unchanged()
        self.validate.assert_not_called()

    def test_dry_run_keeps_validated_changes_staged(self):
        task.publish("update", ["file.txt"], dry_run=True)
        self.assert_unchanged()
        self.assertEqual(self.validate.call_count, 2)

    def test_new_staged_work_during_validation_stays_local(self):
        self.validate.side_effect = lambda *_: self.stage("other.txt", "unfinished")
        with self.assertRaisesRegex(RuntimeError, "暫存內容已改變"):
            task.publish("update", ["file.txt"])
        self.assert_unchanged()
        self.assertEqual(task.value("show", ":other.txt"), "unfinished")

    def test_no_change_skips_validation_and_push(self):
        self.stage("file.txt", "base")
        task.publish("update", ["file.txt"])
        self.validate.assert_not_called()
        self.assertEqual(task.remote_tip("origin"), self.primary)
        self.assertEqual(task.remote_tip("sync"), self.secondary)

    def interrupt_sync(self):
        real_git = task.git

        def offline(*args, **options):
            if args[:2] == ("push", "sync"):
                raise subprocess.CalledProcessError(1, "git push sync")
            return real_git(*args, **options)

        with patch.object(task, "git", offline), self.assertRaises(subprocess.CalledProcessError):
            task.publish("update", ["file.txt"])
        self.assertEqual(task.remote_tip("origin"), task.value("rev-parse", "HEAD"))
        self.assertEqual(task.remote_tip("sync"), self.secondary)

    def test_resume_pushes_only_missing_commit_without_touching_new_work(self):
        self.interrupt_sync()
        pending = task.pending_commits()
        self.stage("new.txt", "in progress")
        with self.assertRaisesRegex(RuntimeError, "--resume"):
            task.publish("other work", ["new.txt"])
        with patch.object(task, "git", wraps=task.git) as calls:
            task.resume()
        pushes = [call.args for call in calls.call_args_list if call.args[0] == "push"]
        self.assertEqual(len(pushes), 2)
        self.assertTrue(all("sync" in args for args in pushes))
        self.assertEqual(task.pending_commits(), {})
        self.assertEqual(task.value("show", ":new.txt"), "in progress")
        for name, sha in pending.items():
            self.assertEqual(task.remote_tip(name), sha)

    def test_resume_stops_if_the_other_repo_advanced(self):
        self.interrupt_sync()
        pending = task.pending_commits()
        concurrent = self.seed_sync("another change", self.secondary)
        with self.assertRaisesRegex(RuntimeError, "sync/main 已變動"):
            task.resume()
        self.assertEqual(task.remote_tip("sync"), concurrent)
        self.assertEqual(task.pending_commits(), pending)
