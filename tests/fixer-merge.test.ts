// fixer/merge: the fixer merges only what GitHub checked, with a stand-in for gh that answers from files.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FIXER = join(import.meta.dir, "../fixer");
const BRANCH = "claude/drift-fixer-7-20261206T120000";
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fixer-merge-"));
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
  [ "\${FAIL:-}" != "$m $p" ] || exit 1
  case "$m $p" in "PUT "*/merge) cp merged "$(printf '%s' "\${p%/merge}" | tr -c 'A-Za-z0-9' _)";; esac
  exit 0
fi
k="$(printf '%s' "$p" | tr -c 'A-Za-z0-9' _)"
[ -f "$k" ] || exit 1
if [ -n "$j" ]; then jq -r "$j" "$k"; else cat "$k"; fi
`);
  chmodSync(join(dir, "gh"), 0o755);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const key = (p: string) => join(dir, `repos/owner/repo/${p}`.replace(/[^A-Za-z0-9]/g, "_"));
const answer = (p: string, v: unknown) => writeFileSync(key(p), JSON.stringify(v));
const version = (ref: string, v: string) =>
  answer(`contents/.claude-plugin/plugin.json?ref=${ref}`, { content: Buffer.from(JSON.stringify({ version: v })).toString("base64") });
const pr = (over: Record<string, unknown> = {}) => ({
  number: 12, state: "open", merged: false, title: "fix: cph-activities:x", created_at: new Date().toISOString(),
  mergeable_state: "clean", head: { sha: "h1", ref: BRANCH, repo: { full_name: "owner/repo" } }, ...over,
});
const verified = (login = "github-actions[bot]") =>
  answer("commits/h1/statuses?per_page=100", [{ context: "drift-fixer/verified", state: "success", creator: { login } }]);
const checks = (test = "success", status = "completed") =>
  answer("commits/h1/check-runs?per_page=100", { check_runs: [
    { name: "test", status, conclusion: status === "completed" ? test : null },
    { name: "browser-tests", status: "completed", conclusion: "skipped" },
  ] });
const release = (conclusion: string) =>
  answer("actions/workflows/release.yml/runs?head_sha=m1&per_page=1", { workflow_runs: [{ status: "completed", conclusion }] });

describe("merge", () => {
  // Each test writes its own GitHub: a pull request ready to merge, then what differs.
  const setUp = () => {
    writeFileSync(join(dir, "calls"), "");
    answer("pulls?state=all&per_page=100", [pr()]);
    answer("pulls/12", pr());
    answer("issues/7", { state: "open" });
    writeFileSync(join(dir, "merged"), JSON.stringify(pr({ state: "closed", merged: true, merge_commit_sha: "m1", merged_at: new Date().toISOString() })));
    answer("pulls/12/commits?per_page=100", [{ sha: "h1", commit: { message: "fix #7" }, parents: [{ sha: "b" }] }]);
    verified(); checks(); version("h1", "0.35.2"); version("main", "0.35.1"); version("m1", "0.35.2"); release("success");
  };
  const merge = (env: Record<string, string> = {}) =>
    Bun.spawnSync([join(FIXER, "merge"), "7"], { env: { PATH: `${dir}:${process.env.PATH}`, GH_REPO: "owner/repo", MERGE_WAIT: "0", PAUSE: "0", ...env } }).exitCode;
  const update = { sha: "u1", commit: { message: "Merge branch 'main'", committer: { name: "GitHub" }, verification: { verified: true } }, parents: [{ sha: "h1" }, { sha: "m0" }] };
  const calls = () => readFileSync(join(dir, "calls"), "utf8");

  test("merges a checked, green patch: squash with its own message, then the release told", () => {
    setUp();
    expect(merge()).toBe(0);
    expect(calls()).toContain("PUT repos/owner/repo/pulls/12/merge merge_method=squash sha=h1 commit_title=fix: cph-activities:x (#12) commit_message=Fixes #7\n");
    expect(calls()).toContain("POST repos/owner/repo/issues/7/comments body=drift-fixer: RESULT merged #12, released as v0.35.2");
  });
  test("waits for the status drift-fixer/verified, and only github-actions' counts", () => {
    setUp(); answer("commits/h1/statuses?per_page=100", []);
    expect(merge()).toBe(10);
    setUp(); verified("hoaj");
    expect(merge()).toBe(10);
    expect(calls()).not.toContain("PUT");
  });
  test("waits for CI, and stops on a red check", () => {
    setUp(); checks("success", "in_progress");
    expect(merge()).toBe(10);
    expect(calls()).toBe("");
    setUp(); checks("failure");
    expect(merge()).toBe(3);
    expect(calls()).not.toContain("PUT");
    expect(calls()).toContain("RESULT needs-you pull request #12 passed the check against the live site, but CI did not (test)");
  });
  test("merges GitHub's own update of the branch, but no merge someone else made", () => {
    setUp();
    answer("pulls/12/commits?per_page=100", [{ sha: "h1", commit: { message: "fix #7" }, parents: [{ sha: "b" }] }, update]);
    expect(merge()).toBe(0);
    for (const other of [{ committer: { name: "hoaj" }, verification: { verified: true } }, { committer: { name: "GitHub" }, verification: { verified: false } }]) {
      setUp();
      answer("pulls/12/commits?per_page=100", [{ sha: "h1", commit: { message: "fix #7" }, parents: [{ sha: "b" }] }, { ...update, commit: { ...update.commit, ...other } }]);
      expect(merge()).toBe(3);
      expect(calls()).not.toContain("PUT");
    }
  });
  test("merges nothing pushed after the checked commit", () => {
    setUp();
    answer("pulls/12/commits?per_page=100", [
      { sha: "h1", commit: { message: "fix #7" }, parents: [{ sha: "b" }] },
      { sha: "h2", commit: { message: "more" }, parents: [{ sha: "h1" }] },
    ]);
    expect(merge()).toBe(3);
    expect(calls()).not.toContain("PUT");
    expect(calls()).toContain("commits after the one GitHub checked");
  });
  test("merges only a patch above main's version", () => {
    for (const [mine, theirs] of [["0.36.0", "0.35.1"], ["1.0.0", "0.35.1"]]) {
      setUp(); version("h1", mine); version("main", theirs);
      expect(merge()).toBe(3);
      expect(calls()).not.toContain("PUT");
      expect(calls()).toContain(`the version ${mine} and main ${theirs}`);
    }
  });
  test("brings a branch main moved past up to date, then waits for CI", () => {
    setUp(); answer("pulls/12", pr({ mergeable_state: "behind" }));
    expect(merge()).toBe(10);
    expect(calls()).toBe("PUT repos/owner/repo/pulls/12/update-branch expected_head_sha=h1\n");
  });
  test("a failed update of the branch is waited out, not stopped on", () => {
    setUp(); answer("pulls/12", pr({ mergeable_state: "behind" }));
    expect(merge({ FAIL: "PUT repos/owner/repo/pulls/12/update-branch" })).toBe(10);
    expect(calls()).not.toContain("RESULT");
  });
  test("main moved on (a conflict, or its version reached): closed, and the fix made anew, also before GitHub checked it", () => {
    const redo = () => {
      answer("commits/h1/statuses?per_page=100", []);
      expect(merge()).toBe(3);
      expect(calls()).toMatch(/^POST repos\/owner\/repo\/issues\/7\/comments body=drift-fixer: RESULT retry main moved on.*\nPATCH repos\/owner\/repo\/pulls\/12 state=closed\n$/);
    };
    setUp(); answer("pulls/12", pr({ mergeable_state: "dirty" })); redo();
    for (const theirs of ["0.35.2", "0.35.10", "0.36.0"]) { setUp(); version("main", theirs); redo(); }
  });
  test("one whose end GitHub did not take stays open, for a later run", () => {
    setUp(); answer("pulls/12", pr({ mergeable_state: "dirty" }));
    expect(merge({ FAIL: "POST repos/owner/repo/issues/7/comments" })).toBe(10);
    expect(calls()).not.toContain("PATCH");
  });
  test("one someone else pushed to is the maintainer's, also when main moved on", () => {
    setUp(); answer("pulls/12", pr({ mergeable_state: "dirty" }));
    answer("pulls/12/commits?per_page=100", [{ sha: "h1", commit: { message: "fix #7" }, parents: [{ sha: "b" }] }, { sha: "h2", commit: { message: "more" }, parents: [{ sha: "h1" }] }]);
    expect(merge()).toBe(3);
    expect(calls()).toContain("RESULT needs-you");
    expect(calls()).not.toContain("PATCH");
  });
  test("a closed issue: nothing to merge it for, and nothing said", () => {
    setUp(); answer("issues/7", { state: "closed" });
    expect(merge()).toBe(3);
    expect(calls()).toBe("");
  });
  test("run again after the merge: waits for the release, then tells the issue once", () => {
    setUp(); writeFileSync(key("pulls/12"), readFileSync(join(dir, "merged")));
    answer("actions/workflows/release.yml/runs?head_sha=m1&per_page=1", { workflow_runs: [{ status: "in_progress", conclusion: null }] });
    expect(merge()).toBe(10);
    expect(calls()).toBe("");
    release("success");
    expect(merge()).toBe(0);
    expect(calls()).toBe("POST repos/owner/repo/issues/7/comments body=drift-fixer: RESULT merged #12, released as v0.35.2\n");
  });
  test("a closed pull request: nothing to do, the issue was told", () => {
    setUp(); answer("pulls/12", pr({ state: "closed" }));
    expect(merge()).toBe(3);
    expect(calls()).toBe("");
  });
  test("a failed release needs the maintainer", () => {
    for (const ended of ["failure", "startup_failure", "action_required"]) {
      setUp(); release(ended);
      expect(merge()).toBe(3);
      expect(calls()).toContain("PUT repos/owner/repo/pulls/12/merge");
      expect(calls()).toContain(`RESULT needs-you pull request #12 is merged, but the release of v0.35.2 ended ${ended}`);
    }
  });
});
