// maintainer/merge: the routine merges only the commit the gate passed and CI checked, in a clone of a repo of its own,
// with a stand-in for gh that answers from files.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const DIR = join(import.meta.dir, "../maintainer");
const FIX = "claude/maintainer-7-20261218T120000";
const GATED = "claude/maintainer-7-20261218T130000";
let dir: string, repo: string, fix: string, gated: string;

const git = (cwd: string, ...a: string[]) => {
  const p = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.hooksPath=/dev/null", ...a], { cwd });
  if (!p.success) throw new Error(`git ${a.join(" ")}: ${p.stderr}`);
  return p.stdout.toString().trim();
};
const put = (path: string, text: string) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), text);
};

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "maintainer-merge-"));
  repo = join(dir, "repo");
  // A GET answers from the file named after its path (every other character an underscore), through --jq; any other
  // call is written to `calls`, and a PUT to a merge swaps in the pull request as merged.
  writeFileSync(join(dir, "gh"), `#!/bin/bash
cd "${dir}"
[ "$1" = api ] || exit 9; shift
m=GET; p=; j=; f=()
while [ $# -gt 0 ]; do
  case "$1" in
    --paginate) ;;
    -X) m="$2"; shift;;
    -f) f+=("$2"); shift;;
    --jq) j="$2"; shift;;
    *) p="$1";;
  esac
  shift
done
if [ "$m" != GET ]; then
  printf '%s %s %s\\n' "$m" "$p" "\${f[*]}" >> calls
  case "$m $p" in "PUT "*/merge) cp merged "$(printf '%s' "\${p%/merge}" | tr -c 'A-Za-z0-9' _)";; esac
  exit 0
fi
k="$(printf '%s' "$p" | tr -c 'A-Za-z0-9' _)"
[ -f "$k" ] || exit 1
if [ -n "$j" ]; then jq -r "$j" "$k"; else cat "$k"; fi
`);
  chmodSync(join(dir, "gh"), 0o755);

  git(dir, "init", "-q", "--bare", "-b", "main", "origin.git");
  git(dir, "clone", "-q", join(dir, "origin.git"), "repo");
  git(repo, "checkout", "-q", "-b", "main");
  mkdirSync(join(repo, "maintainer"));
  for (const f of ["lib.sh", "merge", "gate", "ask", "later", "open-pr"]) {
    copyFileSync(join(DIR, f), join(repo, "maintainer", f));
    chmodSync(join(repo, "maintainer", f), f === "lib.sh" ? 0o644 : 0o755);
  }
  put("server/src/app.ts", "1\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "base");
  git(repo, "push", "-q", "origin", "main");
  git(repo, "checkout", "-q", "-b", FIX);
  put("server/src/app.ts", "2\n");
  git(repo, "commit", "-qam", "fix");
  fix = git(repo, "rev-parse", "HEAD");
  git(repo, "push", "-q", "origin", FIX);
  git(repo, "checkout", "-q", "-b", GATED, "main");
  put("maintainer/gate", 'print("")\n');
  git(repo, "commit", "-qam", "loosen the gate");
  gated = git(repo, "rev-parse", "HEAD");
  git(repo, "push", "-q", "origin", GATED);
  git(repo, "checkout", "-q", "main");
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const key = (p: string) => join(dir, `repos/owner/repo/${p}`.replace(/[^A-Za-z0-9]/g, "_"));
const answer = (p: string, v: unknown) => writeFileSync(key(p), JSON.stringify(v));
const pr = (over: Record<string, unknown> = {}, ref = FIX, sha = fix) => ({
  number: 12, state: "open", merged: false, title: "Fix the server", created_at: new Date().toISOString(),
  mergeable_state: "clean", head: { sha, ref, repo: { full_name: "owner/repo" } }, base: { ref: "main" }, ...over,
});
const checks = (sha: string, test = "success", status = "completed") =>
  answer(`commits/${sha}/check-runs?per_page=100`, { check_runs: [
    { name: "test", status, conclusion: status === "completed" ? test : null },
    { name: "browser-tests", status: "completed", conclusion: "skipped" },
  ] });
const issue = (labels: string[] = [], state = "open") => answer("issues/7", { number: 7, state, title: "x", labels: labels.map((name) => ({ name })) });
const setUp = (p = pr()) => {
  writeFileSync(join(dir, "calls"), "");
  answer("pulls/12", p);
  writeFileSync(join(dir, "merged"), JSON.stringify({ ...p, state: "closed", merged: true }));
  issue();
  answer("issues/7/events?per_page=100", []);
  checks(fix); checks(gated);
};
beforeEach(() => setUp());
const merge = (n = "12") => {
  const p = Bun.spawnSync([join(repo, "maintainer", "merge"), n], { cwd: repo, env: { PATH: `${dir}:${process.env.PATH}`, HOME: join(dir, "home"), GH_REPO: "owner/repo", MERGE_WAIT: "0", PAUSE: "0", SAY_TRIES: "1" } });
  return p.exitCode;
};
const calls = () => readFileSync(join(dir, "calls"), "utf8");

describe("open-pr", () => {
  const open = (time: string, ...commit: string[]) => {
    const branch = `claude/maintainer-7-${time}`;
    git(repo, "checkout", "-q", "-B", branch, "main");
    git(repo, ...commit);
    git(repo, "push", "-q", "-f", "origin", branch);
    git(repo, "checkout", "-q", "main");
    answer(`pulls?state=open&head=owner:${branch}`, [{ number: 12 }]);
    const p = Bun.spawnSync([join(repo, "maintainer", "open-pr"), branch, "A fix", "Refs #7"], { cwd: repo, env: { PATH: `${dir}:${process.env.PATH}`, HOME: join(dir, "home"), GH_REPO: "owner/repo", PAUSE: "0", SAY_TRIES: "1" } });
    return { code: p.exitCode, out: p.stdout.toString() };
  };
  test("a branch whose commits credit no agent", () =>
    expect(open("1", "commit", "-q", "--allow-empty", "-m", "Read Claude's answer")).toEqual({ code: 0, out: "12\n" }));
  test("refused: a commit by Claude, or with an agent's trailer or footer", () => {
    expect(open("2", "-c", "user.name=Claude", "-c", "user.email=noreply@anthropic.com", "commit", "-q", "--allow-empty", "-m", "fix").code).toBe(2);
    expect(open("3", "commit", "-q", "--allow-empty", "-m", "fix\n\nCo-Authored-By: Codex <x@example.invalid>").code).toBe(2);
    expect(open("4", "commit", "-q", "--allow-empty", "-m", "fix\n\nGenerated with [Claude Code](https://x.invalid)").code).toBe(2);
  });
});

describe("merge", () => {
  test("merges the gated, green commit: squash with its own message, which closes the issue", () => {
    expect(merge()).toBe(0);
    // the issue's lock stays for the deploy's check, until maintainer/next runs again
    expect(calls()).toBe(`PUT repos/owner/repo/pulls/12/merge merge_method=squash sha=${fix} commit_title=Fix the server (#12) commit_message=Fixes #7\n`);
  });
  test("the weekly check of the analysis stays open: Refs, and its own report ends it", () => {
    issue(["analysis-check"]);
    expect(merge()).toBe(0);
    expect(calls()).toContain("commit_message=Refs #7\n");
    expect(calls()).not.toContain("maintainer waiting");
  });
  test.each(["collector", "pins"])("a %s issue closes itself: Refs, and it waits a day", (label) => {
    issue([label]);
    expect(merge()).toBe(0);
    expect(calls()).toContain("commit_message=Refs #7\n");
    expect(calls()).toContain("<!-- maintainer waiting ");
    expect(calls()).toContain("POST repos/owner/repo/issues/7/labels labels[]=waiting");
  });
  test("what the gate refuses: no merge, the maintainer asked", () => {
    setUp(pr({}, GATED, gated));
    expect(merge()).toBe(3);
    expect(calls()).not.toContain("/merge ");
    expect(calls()).toContain("maintainer/gate: what the routine is told, checked or started by");
    expect(calls()).toContain("POST repos/owner/repo/issues/7/labels labels[]=needs-you");
  });
  test("the weekly check's refused change: merged by hand it closes nothing, so the maintainer is asked for a comment", () => {
    setUp(pr({}, GATED, gated));
    issue(["analysis-check"]);
    expect(merge()).toBe(3);
    expect(calls()).toContain("Write a comment here when you have");
  });
  test("main's gate judges, even with the branch that loosens it checked out", () => {
    setUp(pr({}, GATED, gated));
    git(repo, "checkout", "-q", GATED);
    try {
      expect(merge()).toBe(3);
    } finally {
      git(repo, "checkout", "-q", "main");
    }
    expect(calls()).not.toContain("/merge ");
  });
  test("a revert is merged also when its issue is closed, and closes nothing", () => {
    setUp(pr({ title: 'Revert "Fix the server (#11)"' }));
    issue([], "closed");
    expect(merge()).toBe(0);
    expect(calls()).toContain("commit_message=Refs #7\n");
  });
  test("six hours count from when a run last took the issue up", () => {
    setUp(pr({ created_at: new Date(Date.now() - 7 * 3600e3).toISOString(), mergeable_state: "unknown" }));
    answer("issues/7/events?per_page=100", [{ event: "labeled", label: { name: "maintainer-working" }, created_at: new Date(Date.now() - 3600e3).toISOString() }]);
    expect(merge()).toBe(10);
    expect(calls()).toBe("");
  });
  test("a head GitHub names that is not the branch's: waits, merges nothing", () => {
    setUp(pr({}, FIX, "0".repeat(40)));
    expect(merge()).toBe(10);
    expect(calls()).toBe("");
  });
  test("waits for CI; a red check is the routine's to fix", () => {
    checks(fix, "success", "in_progress");
    expect(merge()).toBe(10);
    expect(calls()).toBe("");
    checks(fix, "failure");
    expect(merge()).toBe(4);
    expect(calls()).toBe("");
  });
  test("brings a branch main moved past up to date, then checks it again", () => {
    setUp(pr({ mergeable_state: "behind" }));
    expect(merge()).toBe(10);
    expect(calls()).toBe(`PUT repos/owner/repo/pulls/12/update-branch expected_head_sha=${fix}\n`);
  });
  test("a branch that no longer merges: the maintainer asked", () => {
    setUp(pr({ mergeable_state: "dirty" }));
    expect(merge()).toBe(3);
    expect(calls()).toContain("no longer merges into main");
    expect(calls()).not.toContain("/merge ");
  });
  test("six hours unmerged: the maintainer asked", () => {
    setUp(pr({ created_at: new Date(Date.now() - 7 * 3600e3).toISOString(), mergeable_state: "unknown" }));
    expect(merge()).toBe(3);
    expect(calls()).toContain("six hours after it was opened");
  });
  test("a closed issue or pull request: nothing merged, nothing said", () => {
    issue([], "closed");
    expect(merge()).toBe(3);
    expect(calls()).not.toContain("comments");
    setUp(pr({ state: "closed" }));
    expect(merge()).toBe(3);
    expect(calls()).not.toContain("comments");
  });
  test("only a pull request of the routine's, from this repo", () => {
    setUp(pr({}, "claude/other-7-20261218T120000"));
    expect(merge()).toBe(2);
    setUp(pr({ head: { sha: fix, ref: FIX, repo: { full_name: "someone/repo" } } }));
    expect(merge()).toBe(2);
    setUp(pr({ base: { ref: "other" } }));
    expect(merge()).toBe(2);
    expect(merge("x")).toBe(2);
    expect(calls()).toBe("");
  });
});
