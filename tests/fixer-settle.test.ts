// fixer/settle: what the daily check says of the issues the fixer's machine did not see, with a stand-in for gh that
// answers from files; and the lines drift-check.yml makes for it of the check's table.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const START = "2026-12-20T12:00:00Z", BEFORE = "2026-12-20T00:00:00Z", AFTER = "2026-12-20T12:30:00Z";
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fixer-settle-"));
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
if [ "$m" != GET ]; then [[ "$p" == */comments ]] || printf '%s %s %s\\n' "$m" "\${p#repos/owner/repo/issues/}" "\${f[*]}" >> calls; exit 0; fi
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
  answer("pulls?state=open&per_page=100", []);
});

const answer = (p: string, v: unknown) => writeFileSync(join(dir, `repos/owner/repo/${p}`.replace(/[^A-Za-z0-9]/g, "_")), JSON.stringify(v));
/** The one issue there is, #7 of the skill shop, with its fixer label put on at `at`. */
const issue = (labels: string[], at = BEFORE, state = "open", title = "cph-activities:shop:list:zod:x:invalid_type", closedBy = "github-actions[bot]") => {
  const it = { number: 7, state, title, closed_by: state === "closed" ? { login: closedBy } : null, labels: labels.map((name) => ({ name })) };
  answer("issues/7", it);
  answer("issues/7/events?per_page=100", labels.map((name) => ({ event: "labeled", label: { name }, created_at: at })));
  answer("issues?state=open&creator=github-actions%5Bbot%5D&per_page=100", state === "open" ? [it] : []);
};
const settle = (rows: string) => {
  const p = Bun.spawnSync([join(ROOT, "fixer/settle"), START], { stdin: new TextEncoder().encode(rows), env: { PATH: `${dir}:${process.env.PATH}`, GH_REPO: "owner/repo", PAUSE: "0" } });
  expect(p.exitCode).toBe(0);
  return readFileSync(join(dir, "calls"), "utf8");
};

test("found again: the fixer's, as real", () => {
  issue(["drift", "fixer-passes"]);
  const calls = settle("other ok 1 \nshop drift 0  #7 ");
  expect(calls).toContain("POST 7/labels labels[]=fixer-seen-again\n");
  expect(calls).toContain("DELETE 7/labels/fixer-passes");
});
test("found again after it was closed on a check that passed: opened again", () => {
  issue(["drift", "fixer-passes"], BEFORE, "closed");
  expect(settle("shop drift 0  #7 ")).toContain("PATCH 7 state=open\n");
});
test("closed by the maintainer or a merge: left alone", () => {
  issue(["drift", "fixer-passes"], BEFORE, "closed", undefined, "hoaj");
  expect(settle("shop drift 0  #7 ")).toBe("");
});
for (const l of ["fixer-passes", "fixer-seen-again", "fixer-stopped"])
  test(`the check passes: an issue with ${l} is closed`, () => {
    issue(["drift", l]);
    expect(settle("shop ok 9  ")).toContain("PATCH 7 state=closed\n");
  });
test("a failed check's issue too, also of a site that blocked GitHub", () => {
  for (const kind of ["timeout", "blocked"]) {
    writeFileSync(join(dir, "calls"), "");
    issue(["bug", "fixer-stopped"], BEFORE, "open", `check: cph-activities:shop: the daily check failed (${kind})`);
    expect(settle("shop ok 9  ")).toContain("PATCH 7 state=closed\n");
  }
});
test("a label from after the check began waits for the next one, either way", () => {
  issue(["drift", "fixer-passes"], AFTER);
  expect(settle("shop drift 0  #7 ")).toBe("");
  expect(settle("shop ok 9  ")).toBe("");
});
test("left alone: a skill not checked or failing otherwise, one stopped and found again, one being worked on, one with a pull request", () => {
  issue(["drift", "fixer-passes"]);
  expect(settle("other ok 1  ")).toBe("");
  expect(settle("shop network 0  ")).toBe("");
  expect(settle("shop drift 0  ")).toBe("");
  issue(["drift", "fixer-stopped"]);
  expect(settle("shop drift 0  #7 ")).toBe("");
  issue(["drift", "fixer-seen-again", "fixer-working"], "2026-12-20T10:00:00Z");
  expect(settle("shop ok 9  ")).toBe("");
  issue(["drift", "fixer-stopped"]);
  answer("pulls?state=open&per_page=100", [{ head: { ref: "claude/drift-fixer-7-20261220T100000" } }]);
  expect(settle("shop ok 9  ")).toBe("");
});
test("a run that died with its label on does not keep the issue open", () => {
  issue(["drift", "fixer-passes", "maintainer-working"]);
  expect(settle("shop ok 9  ")).toContain("PATCH 7 state=closed\n");
});
test("a pass that skipped an Operation closes no Drift, but a failed check's issue", () => {
  const title = "cph-activities:vega:list:zod:x:y"; // vega is a skill of this repo
  issue(["drift", "fixer-stopped"], BEFORE, "open", title);
  expect(settle("vega ok 0  ")).toBe("");
  issue(["bug", "fixer-stopped"], BEFORE, "open", "check: cph-activities:vega: the daily check failed (timeout)");
  expect(settle("vega ok 0  ")).toContain("PATCH 7 state=closed\n");
});
test("three days without a check that tells: the maintainer's", () => {
  issue(["drift", "fixer-passes"], "2026-12-17T00:00:00Z");
  const calls = settle("shop off 0  ");
  expect(calls).toContain("POST 7/labels labels[]=fixer-stopped labels[]=needs-you\n");
  expect(calls).toContain("POST 7/assignees assignees[]=owner\n");
});
test("drift-check.yml's awk makes the lines settle reads of the check's table", () => {
  const awk = readFileSync(join(ROOT, ".github/workflows/drift-check.yml"), "utf8").match(/awk -F'\|' '(.*)' "/)![1]!;
  const table = ["cph-activities:shop 0.66.0", "  ok: 1", "| Skill | Version | Result | Detail | Issues |", "|---|---|---|---|---|",
    "| shop | 0.66.0 | ok | 1 Operation(s) ok |  |", "| bar | 0.66.0 | error | a \\| b | #348 #349 |", "| p | 0.66.0 | no-session | skipped |  |"].join("\n");
  const p = Bun.spawnSync(["awk", "-F|", awk], { stdin: new TextEncoder().encode(table) });
  expect(p.stdout.toString().split("\n").map((l) => l.trim().replace(/ +/g, " "))).toEqual(["shop ok 1", "bar error 0 #348 #349", "p no-session 0", ""]);
});
