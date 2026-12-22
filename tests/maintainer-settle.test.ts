// maintainer/settle: what the daily check says of its own issues, with a stand-in for gh that answers from files; and the
// lines drift-check.yml makes for it of the check's table.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const START = "2026-12-20T12:00:00Z", BEFORE = "2026-12-20T00:00:00Z", AFTER = "2026-12-20T12:30:00Z";
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "maintainer-settle-"));
  writeFileSync(join(dir, "gh"), `#!/bin/bash
cd "${dir}"
shift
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
if [ "$m" != GET ]; then [[ "$p" == */comments ]] && echo "\${f[*]}" >> said; [[ "$p" == */comments ]] || printf '%s %s %s\\n' "$m" "\${p#repos/owner/repo/issues/}" "\${f[*]}" >> calls; exit 0; fi
k="$(printf '%s' "$p" | tr -c 'A-Za-z0-9' _)"
[ -f "$k" ] || exit 1
if [ -n "$j" ]; then jq -r "$j" "$k"; else cat "$k"; fi
`);
  chmodSync(join(dir, "gh"), 0o755);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  for (const f of new Bun.Glob("repos_*").scanSync(dir)) rmSync(join(dir, f));
  writeFileSync(join(dir, "calls"), "");
  writeFileSync(join(dir, "said"), "");
  answer("pulls?state=open&per_page=100", []);
});

const answer = (p: string, v: unknown) => writeFileSync(join(dir, `repos/owner/repo/${p}`.replace(/[^A-Za-z0-9]/g, "_")), JSON.stringify(v));
type Options = { labels?: string[]; state?: string; title?: string; closedBy?: string; closedAt?: string; createdAt?: string; labelledAt?: string };
/** The one issue there is, #7 of the skill shop. */
const issue = ({ labels = ["drift"], state = "open", title = "cph-activities:shop:list:zod:x:invalid_type", closedBy = "github-actions[bot]", closedAt = BEFORE, createdAt = BEFORE, labelledAt = BEFORE }: Options = {}) => {
  const closed = state === "closed";
  const it = { number: 7, state, title, created_at: createdAt, closed_at: closed ? closedAt : null, closed_by: closed ? { login: closedBy } : null, labels: labels.map((name) => ({ name })) };
  answer("issues/7", it);
  answer("issues/7/events?per_page=100", labels.map((name) => ({ event: "labeled", label: { name }, created_at: labelledAt })));
  answer("issues?state=open&creator=github-actions%5Bbot%5D&per_page=100", closed ? [] : [it]);
};
const settle = (rows: string) => {
  const p = Bun.spawnSync([join(ROOT, "maintainer/settle"), START], { stdin: new TextEncoder().encode(rows), env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, GH_REPO: "owner/repo", PAUSE: "0" } });
  expect(p.stderr.toString()).toBe("");
  expect(p.exitCode).toBe(0);
  return readFileSync(join(dir, "calls"), "utf8");
};
const CLOSED = "PATCH 7 state=closed\n", OPENED = "PATCH 7 state=open\n";

test("found again after it was closed on a check that passed: opened again", () => {
  issue({ state: "closed" });
  expect(settle("other ok 1 \nshop drift 0  #7 ")).toBe(OPENED);
});
test("closed by the maintainer or a merge, or since the check began: left closed", () => {
  issue({ state: "closed", closedBy: "hoaj" });
  expect(settle("shop drift 0  #7 ")).toBe("");
  issue({ state: "closed", closedAt: AFTER });
  expect(settle("shop drift 0  #7 ")).toBe("");
});
test("found again while it waits: said on the issue, once a check began after the wait", () => {
  const said = () => readFileSync(join(dir, "said"), "utf8");
  issue({ labels: ["drift", "waiting"], labelledAt: AFTER });
  expect(settle("shop drift 0  #7 ") + said()).toBe("");
  issue({ labels: ["drift"] });
  expect(settle("shop drift 0  #7 ") + said()).toBe("");
  issue({ labels: ["drift", "waiting"] });
  expect(settle("shop drift 0  #7 ") + said()).toBe("body=The daily check found this again.\n");
});
test("a failed check's issue that a merge closed: opened again once the fix is released and the check still fails", () => {
  const it = { state: "closed", closedBy: "hoaj", title: "check: cph-activities:shop: the daily check failed (bug)" };
  issue({ ...it, labels: ["bug"] });
  expect(settle("shop bug 0  #7 ")).toBe("");
  issue({ ...it, labels: ["bug", "fixed-in:v1.2.3"], labelledAt: AFTER });
  expect(settle("shop bug 0  #7 ")).toBe("");
  issue({ ...it, labels: ["bug", "fixed-in:v1.2.3"] });
  expect(settle("shop bug 0  #7 ")).toBe(OPENED);
});
for (const l of ["waiting", "needs-you"])
  test(`the check passes: an issue with ${l} is closed`, () => {
    issue({ labels: ["drift", l] });
    expect(settle("shop ok 9  ")).toBe(CLOSED);
  });
test("a failed check's issue too, also of a site that blocked GitHub", () => {
  for (const kind of ["timeout", "blocked"]) {
    writeFileSync(join(dir, "calls"), "");
    issue({ labels: ["bug"], title: `check: cph-activities:shop: the daily check failed (${kind})` });
    expect(settle("shop ok 9  ")).toBe(CLOSED);
  }
});
test("left alone: filed since the check began, a skill not checked or failing otherwise, another kind of issue", () => {
  issue({ createdAt: AFTER });
  expect(settle("shop ok 9  ")).toBe("");
  issue();
  expect(settle("other ok 1  ")).toBe("");
  expect(settle("shop network 0  ")).toBe("");
  issue({ title: "failed: ci on main" });
  expect(settle("shop ok 9  ")).toBe("");
});
test("left alone: one with a pull request, one being worked on; a run that died does not keep it open", () => {
  issue();
  answer("pulls?state=open&per_page=100", [{ head: { ref: "claude/maintainer-7-20261220T100000" } }]);
  expect(settle("shop ok 9  ")).toBe("");
  answer("pulls?state=open&per_page=100", []);
  issue({ labels: ["drift", "maintainer-working"], labelledAt: new Date(Date.now() - 3600e3).toISOString() });
  expect(settle("shop ok 9  ")).toBe("");
  issue({ labels: ["drift", "maintainer-working"] });
  expect(settle("shop ok 9  ")).toBe(CLOSED);
});
test("a pass that skipped an Operation closes no Drift, but a failed check's issue", () => {
  issue({ title: "cph-activities:vega:list:zod:x:y" }); // vega is a skill of this repo
  expect(settle("vega ok 0  ")).toBe("");
  issue({ labels: ["bug"], title: "check: cph-activities:vega: the daily check failed (timeout)" });
  expect(settle("vega ok 0  ")).toBe(CLOSED);
});
test("drift-check.yml's awk makes the lines settle reads of the check's table", () => {
  const awk = readFileSync(join(ROOT, ".github/workflows/drift-check.yml"), "utf8").match(/awk -F'\|' '(.*)' "/)![1]!;
  const table = ["cph-activities:shop 0.66.0", "  ok: 1", "| Skill | Version | Result | Detail | Issues |", "|---|---|---|---|---|",
    "| shop | 0.66.0 | ok | 1 Operation(s) ok |  |", "| bar | 0.66.0 | error | a \\| b | #348 #349 |", "| p | 0.66.0 | no-session | skipped |  |"].join("\n");
  const p = Bun.spawnSync(["awk", "-F|", awk], { stdin: new TextEncoder().encode(table) });
  expect(p.stdout.toString().split("\n").map((l) => l.trim().replace(/ +/g, " "))).toEqual(["shop ok 1", "bar error 0 #348 #349", "p no-session 0", ""]);
});
