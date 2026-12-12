"""Verify a reviewed Git index and publish the same change on two independent histories."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory


REMOTES = {
    "origin": "https://github.com/goldshoot0720protonmail/JobSeeking.git",
    "sync": "https://github.com/subser111t/JobSeeking.git",
}
MAIN = "refs/heads/main"
PENDING = "refs/jobseeking/pending"


def git(*args, index=None, data=None):
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    if index is not None:
        env["GIT_INDEX_FILE"] = str(index)
    return subprocess.check_output(["git", *args], env=env, input=data)


def value(*args, **kwargs):
    return git(*args, **kwargs).decode().strip()


def remote_tip(name):
    lines = value("ls-remote", "--symref", name, "HEAD", MAIN).splitlines()
    if f"ref: {MAIN}\tHEAD" not in lines:
        raise RuntimeError(f"{name} 的預設分支不是 main，請核對遠端。")
    for line in lines:
        if line.endswith("\t" + MAIN):
            return line.split()[0]
    raise RuntimeError(f"找不到 {name}/main。")


def fetch_base(name, url):
    for options in [[], ["--push"]]:
        if value("remote", "get-url", "--all", *options, name) != url:
            raise RuntimeError(f"請確認 {name} 的讀取與推送網址均為 {url}")
    tip = remote_tip(name)
    git("fetch", "--quiet", "--no-tags", name, MAIN)
    if value("rev-parse", f"refs/remotes/{name}/main") != tip:
        raise RuntimeError(f"{name}/main 已更新，請重查差異。")
    print(f"{name}/main  {tip}", flush=True)
    return tip


def validate(tree, folder):
    index = folder / "index"
    export = folder / "project"
    export.mkdir(parents=True)
    git("read-tree", tree, index=index)
    git("checkout-index", "--all", f"--prefix={export.as_posix()}/", index=index)
    npm = shutil.which("npm")
    if not npm:
        raise RuntimeError("找不到 npm。")
    for args in (["ci"], ["test"], ["run", "build"]):
        subprocess.run([npm, *args], cwd=export, check=True)


def sync_tree(base, head, staged, folder):
    if value("rev-parse", base + "^{tree}") == value("rev-parse", head + "^{tree}"):
        return staged
    # Apply only the reviewed patch. Keep files and edits specific to the second repo.
    index = folder / "sync-index"
    git("read-tree", base, index=index)
    patch = git("diff", "--binary", "--full-index", "--no-renames", head, staged)
    git("apply", "--cached", "--3way", index=index, data=patch)
    return value("write-tree", index=index)


def check_branch():
    if value("rev-parse", "--show-prefix") or value("symbolic-ref", "HEAD") != MAIN:
        raise RuntimeError("請從專案根目錄的 main 分支執行。")
    git_dir = Path(value("rev-parse", "--absolute-git-dir"))
    for marker in ("MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge", "rebase-apply", "sequencer"):
        if (git_dir / marker).exists():
            raise RuntimeError(f"有 Git 操作進行中，請先核對 {marker}。")


def pending_commits():
    lines = value("for-each-ref", "--format=%(refname) %(objectname)", PENDING).splitlines()
    return {ref.rsplit("/", 1)[-1]: sha for ref, sha in map(str.split, lines)}


def push_commits(commits, bases):
    for name, sha in commits.items():
        if sha != bases[name]:
            print(f"準備推送 {name}/main  {sha}", flush=True)
            git("push", "--dry-run", name, f"{sha}:{MAIN}")
    for name, sha in commits.items():
        if sha != bases[name]:
            git("push", name, f"{sha}:{MAIN}")
        if remote_tip(name) != sha:
            raise RuntimeError(f"{name}/main 最新提交與 {sha} 不符，請核對。")
        print(f"已核對 {name}/main  {sha}", flush=True)
    deletes = "".join(f"delete {PENDING}/{name} {sha}\n" for name, sha in commits.items())
    git("update-ref", "--stdin", data=deletes.encode())


def resume():
    check_branch()
    commits = pending_commits()
    if not commits:
        print("沒有待補推的提交。")
        return
    if commits.keys() != REMOTES.keys() or commits["origin"] != value("rev-parse", "HEAD"):
        raise RuntimeError("本機分支與待補推的提交不符，請核對。")
    bases = {name: fetch_base(name, url) for name, url in REMOTES.items()}
    for name, sha in commits.items():
        if bases[name] != sha and value("show", "-s", "--format=%P", sha) != bases[name]:
            raise RuntimeError(f"{name}/main 已變動，請重新核對，未補推。")
    push_commits(commits, bases)


def publish(message, paths, dry_run=False):
    check_branch()
    if pending_commits():
        raise RuntimeError("上次推送未完成，請先核對並用 --resume 補推。")
    head = value("rev-parse", "HEAD")
    staged = value("write-tree")
    names = git("diff", "--no-renames", "--name-only", "-z", head, staged).split(b"\0")[:-1]
    if not names:
        print("沒有已暫存的變更，略過提交。")
        return
    if set(map(os.fsdecode, names)) != set(paths):
        raise RuntimeError("暫存內容和指定檔案不一致，請檢查 git diff --cached --name-status。")
    ignored = set(git("ls-files", "--cached", "--ignored", "--exclude-standard", "-z").split(b"\0"))
    for path in paths:
        file = Path(path.lower())
        if (os.fsencode(path) in ignored or file.name.startswith(".env")
                or file.name in {".npmrc", "credentials.json", "id_rsa", "id_ed25519"}
                or file.suffix in {".pem", ".key", ".p12", ".pfx", ".jks"}):
            raise RuntimeError(f"排除敏感檔案或本機產物：{path}")
    print(value("diff", "--stat", head, staged), flush=True)
    bases = {name: fetch_base(name, url) for name, url in REMOTES.items()}
    if head != bases["origin"]:
        raise RuntimeError("本機 HEAD 與 origin/main 不一致，請先核對未推送的提交和遠端更新。")
    with TemporaryDirectory(prefix="JobSeeking-commit-") as tmp:
        folder = Path(tmp)
        second = sync_tree(bases["sync"], head, staged, folder)
        validate(staged, folder / "origin")
        if second != staged:
            validate(second, folder / "sync")
    if dry_run:
        print("驗證完成，試跑未提交或推送。")
        return
    if any(remote_tip(name) != base for name, base in bases.items()):
        raise RuntimeError("驗證期間遠端有更新，請重新核對。")
    check_branch()
    if value("rev-parse", "HEAD") != head or value("write-tree") != staged:
        raise RuntimeError("驗證期間本機提交或暫存內容已改變。")
    # Avoid Git's generated account@hostname identity on unconfigured machines.
    identity = []
    if not value("config", "--default", "", "--get", "user.email"):
        identity = ["-c", "user.name=Codex", "-c", "user.email=codex@users.noreply.github.com"]
    # Freeze the validated index even if a different task stages a file during commit.
    with TemporaryDirectory(prefix="JobSeeking-index-") as tmp:
        index = Path(tmp) / "index"
        git("read-tree", staged, index=index)
        git(*identity, "commit", "-m", message, index=index)
    primary = value("rev-parse", "HEAD")
    if value("rev-parse", primary + "^{tree}") != staged or value("show", "-s", "--format=%P", primary) != head:
        raise RuntimeError("本機提交與驗證版本不同，已停止推送。")
    mirror = bases["sync"]
    if second != value("rev-parse", mirror + "^{tree}"):
        mirror = value(*identity, "commit-tree", second, "-p", mirror, "-m", message)
    commits = {"origin": primary, "sync": mirror}
    # Keep both validated commits reachable until both remote tips are confirmed.
    creates = "".join(f"create {PENDING}/{name} {sha}\n" for name, sha in commits.items())
    git("update-ref", "--stdin", data=creates.encode())
    push_commits(commits, bases)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("-m", "--message")
    action.add_argument("--resume", action="store_true", help="Retry the last verified pair of commits.")
    parser.add_argument("--dry-run", action="store_true", help="Validate without committing or pushing.")
    parser.add_argument("paths", nargs="*", help="Exact repository-relative paths staged for this change.")
    args = parser.parse_args()
    if args.resume and (args.paths or args.dry_run):
        parser.error("--resume must be used alone")
    if not args.resume and not args.paths:
        parser.error("list the staged paths after --")
    try:
        if args.resume:
            resume()
        else:
            publish(args.message, args.paths, args.dry_run)
    except (OSError, RuntimeError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
