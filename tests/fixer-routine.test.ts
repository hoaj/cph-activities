// fixer/next and fixer/open-pr: what the routine runs, in a clone of a repo of its own, with a stand-in for gh that
// answers from files.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const FIXER = join(import.meta.dir, "../fixer");
const TITLE = "cph-activities:shop:listThings:zod:x:invalid_type";
let dir: string, repo: string, home: string, base: string;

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
  dir = mkdtempSync(join(tmpdir(), "fixer-routine-"));
  repo = join(dir, "repo"); home = join(dir, "home");
  // A GET answers from the file named after its path (every other character an underscore), through --jq; any other
  // call is written to `calls`. FAIL="<method> <path>" makes that call fail; opening a pull request answers 12.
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
  case "$m $p" in "POST "*/pulls) [ -z "$j" ] || echo 12;; esac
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
  for (const f of ["next", "lib.sh", "report", "relay", "open-pr", "gate"]) {
    mkdirSync(join(repo, "fixer"), { recursive: true });
    copyFileSync(join(FIXER, f), join(repo, "fixer", f));
    chmodSync(join(repo, "fixer", f), f === "lib.sh" ? 0o644 : 0o755);
  }
  put(".claude-plugin/plugin.json", '{"version": "0.1.0"}\n');
  put("skills/shop/cli/src/operations/x.ts", "export default {};\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-qm", "base");
  git(repo, "push", "-q", "origin", "main");
  base = git(repo, "rev-parse", "HEAD");
  // The fix open-pr takes over.
  git(repo, "checkout", "-q", "-b", "fix/7");
  put(".claude-plugin/plugin.json", '{"version": "0.1.1"}\n');
  put("skills/shop/cli/src/operations/x.ts", "export default { a: 1 };\n");
  git(repo, "commit", "-qam", "fix");
  git(repo, "checkout", "-q", "main");
});
afterAll(() => {
  chmodSync(join(home, ".drift-fixer"), 0o755);
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  // The once-a-session setup done, and nothing seen yet.
  rmSync(home, { recursive: true, force: true });
  mkdirSync(join(home, ".drift-fixer"), { recursive: true });
  for (const f of ["ready", "seen"]) writeFileSync(join(home, ".drift-fixer", f), "");
  writeFileSync(join(dir, "calls"), "");
  git(repo, "checkout", "-q", "-f", "main");
  // open-pr names its branch by the second: two tests in one second would push to the same branch, and the second push be refused
  const origin = ["--git-dir", join(dir, "origin.git")];
  for (const ref of git(dir, ...origin, "for-each-ref", "--format=%(refname)", "refs/heads/claude/").split("\n").filter(Boolean)) git(dir, ...origin, "update-ref", "-d", ref);
});

const key = (p: string) => join(dir, `repos/owner/repo/${p}`.replace(/[^A-Za-z0-9]/g, "_"));
const answer = (p: string, v: unknown) => writeFileSync(key(p), JSON.stringify(v));
const issues = (...list: unknown[]) => answer("issues?state=open&creator=github-actions%5Bbot%5D&per_page=100", list);
const pulls = (...list: unknown[]) => answer("pulls?state=open&per_page=100", list);
const issue = (n: number, labels: string[] = ["drift"], over: Record<string, unknown> = {}) => {
  const it = { number: n, state: "open", title: TITLE, body: "", user: { login: "github-actions[bot]" }, labels: labels.map((name) => ({ name })), created_at: "2026-12-01T00:00:00Z", ...over };
  answer(`issues/${n}`, it);
  return it;
};
const run = (args: string[], env: Record<string, string> = {}) => {
  const p = Bun.spawnSync([join(repo, "fixer", args[0]!), ...args.slice(1)], { cwd: repo, env: { PATH: `${dir}:${process.env.PATH}`, HOME: home, GH_REPO: "owner/repo", PAUSE: "0", ...env } });
  return { code: p.exitCode, out: p.stdout.toString(), err: p.stderr.toString() };
};
const calls = () => readFileSync(join(dir, "calls"), "utf8");

describe("next", () => {
  test("a pull request of the fixer an earlier run left open is merged first", () => {
    pulls({ number: 12, head: { ref: "claude/drift-fixer-7-20261206T120000", repo: { full_name: "owner/repo" } } });
    issues();
    issue(7);
    const r = run(["next"]);
    expect(r.out).toStartWith("MERGE 7\n");
  });
  test("given an issue (the maintainer routine's), only that one", () => {
    pulls({ number: 12, head: { ref: "claude/drift-fixer-7-20261206T120000", repo: { full_name: "owner/repo" } } },
      { number: 13, head: { ref: "claude/drift-fixer-8-20261206T120000", repo: { full_name: "owner/repo" } } });
    issues();
    issue(7); issue(8);
    expect(run(["next", "8"]).out).toStartWith("MERGE 8\n");
    expect(run(["next", "9"]).out).toBe("NONE\n");
  });
  test("one whose issue is closed waits, and blocks every other issue without a word", () => {
    pulls({ number: 12, head: { ref: "claude/drift-fixer-7-20261206T120000", repo: { full_name: "owner/repo" } } });
    issue(7, ["drift"], { state: "closed" });
    issues(issue(8));
    expect(run(["next"]).out).toBe("NONE\n");
    expect(calls()).not.toContain("comments");
    expect(calls()).not.toContain("fixer-working");
  });
  test("an issue still fixer-working from a run that did not finish is an outage", () => {
    pulls();
    issues(issue(7, ["drift", "fixer-working", "fixer-retry-2"]));
    answer("issues/7/events?per_page=100", [{ event: "labeled", label: { name: "fixer-working" }, created_at: "2026-01-01T00:00:00Z" }]);
    expect(run(["next"]).out).toBe("NONE\n");
    expect(calls()).toContain("POST repos/owner/repo/issues/7/comments body=drift-fixer: RESULT retry the fixer's last run on it did not finish\n");
  });
  test.skipIf(process.getuid?.() === 0)("files it cannot write are an outage, not a check that fails otherwise", () => {
    pulls();
    issues(issue(7));
    chmodSync(join(home, ".drift-fixer"), 0o555);
    try {
      expect(run(["next"]).out).toBe("NONE\n");
    } finally {
      chmodSync(join(home, ".drift-fixer"), 0o755);
    }
    expect(calls()).toContain("POST repos/owner/repo/issues/7/labels labels[]=fixer-retry-1\n");
    expect(calls()).not.toContain("RESULT gave-up");
  });
});

describe("next, on the fixer's own check", () => {
  // stand-ins for what check_repo runs: `check` answers CHECK and exits CHECK_EXIT
  const tool = (name: string, text: string) => { writeFileSync(join(dir, name), `#!/bin/bash\n${text}\n`); chmodSync(join(dir, name), 0o755); };
  const TOOLS = ["bun", "timeout"];
  beforeEach(() => { pulls(); tool("bun", "exit 0"); tool("timeout", `printf '%s' "$CHECK"; exit "$CHECK_EXIT"`); });
  afterAll(() => TOOLS.forEach((t) => rmSync(join(dir, t), { force: true })));
  const PASSES = { CHECK: '{"ok":true}', CHECK_EXIT: "0" };
  const drift = (fingerprint: string) => ({ CHECK: JSON.stringify({ ok: false, error: { kind: "drift", drifts: [{ fingerprint }] } }), CHECK_EXIT: "3" });
  test("the same Drift here: handed out", () => {
    issues(issue(7));
    const r = run(["next"], drift(TITLE));
    expect(r.out).toStartWith("FIX 7\n");
    expect(r.out).toContain("`check --writes` exit 3, its envelope");
  });
  for (const [what, env] of [["passes", PASSES], ["fails otherwise", drift("cph-activities:shop:other:zod:y:z")]] as const) {
    test(`check ${what} here: left to the next daily check, not stopped`, () => {
      issues(issue(7));
      expect(run(["next"], env).out).toBe("NONE\n");
      expect(calls()).toBe("POST repos/owner/repo/issues/7/labels labels[]=fixer-passes\n");
    });
    test(`check ${what} here, but the daily check found it again: handed out, and said`, () => {
      issues(issue(7, ["drift", "fixer-seen-again"]));
      const r = run(["next"], env);
      expect(r.out).toStartWith("FIX 7\n");
      expect(r.out).toContain("WITHOUT this failure");
    });
  }
  test("one that waits for the daily check is not taken", () => {
    issues(issue(7, ["drift", "fixer-passes"]));
    expect(run(["next"], drift(TITLE)).out).toBe("NONE\n");
    expect(calls()).toBe("");
  });
});

describe("open-pr", () => {
  // What next hands out for issue 7.
  const handOut = () => {
    const d = join(home, ".drift-fixer", "7");
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, "base"), `${base}\n`);
    writeFileSync(join(d, "skill"), "shop\n");
    writeFileSync(join(d, "issue.json"), JSON.stringify({ number: 7, title: TITLE }));
  };
  test("pushes the fix as one commit and opens the pull request", () => {
    handOut();
    const r = run(["open-pr", "7"]);
    expect(r.out).toContain("opened #12");
    expect(git(dir, "--git-dir", join(dir, "origin.git"), "branch", "--list", "claude/drift-fixer-7-*")).not.toBe("");
    expect(calls()).toContain("POST repos/owner/repo/pulls title=fix: " + TITLE);
  });
  test("a push that fails is an outage", () => {
    handOut();
    git(repo, "remote", "set-url", "origin", join(dir, "nonexistent"));
    try {
      run(["open-pr", "7"]);
    } finally {
      git(repo, "remote", "set-url", "origin", join(dir, "origin.git"));
    }
    expect(calls()).toContain("POST repos/owner/repo/issues/7/comments body=drift-fixer: RESULT retry could not push claude/drift-fixer-7-");
  });
  test("a pull request GitHub does not open is an outage", () => {
    handOut();
    run(["open-pr", "7"], { FAIL: "POST repos/owner/repo/pulls" });
    expect(calls()).toContain("POST repos/owner/repo/issues/7/comments body=drift-fixer: RESULT retry could not open the pull request from claude/drift-fixer-7-");
  });
});
