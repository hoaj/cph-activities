// maintainer/failed: one open issue for each workflow or deployment that fails, with a stand-in for gh; and failures.yml's list.
import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "maintainer-failed-"));
  // A GET answers with `issues`, through --jq; any other call is written to `calls`, and a new issue is number 9.
  writeFileSync(join(dir, "gh"), `#!/bin/bash
cd "${dir}"
shift; m=GET; p=; j=; f=()
while [ $# -gt 0 ]; do
  case "$1" in --paginate) ;; -X) m="$2"; shift;; -f) f+=("$2"); shift;; --jq) j="$2"; shift;; *) p="$1";; esac
  shift
done
if [ "$m" = GET ]; then [ -f issues ] || exit 1; jq -r "$j" issues; exit; fi
printf '%s %s %s\\n' "$m" "$p" "\${f[*]}" >>calls
[ -z "$j" ] || echo '{"number": 9}' | jq -r "$j"
`);
  chmodSync(join(dir, "gh"), 0o755);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const open = (...titles: string[]) => writeFileSync(join(dir, "issues"), JSON.stringify(titles.map((title, i) => ({ number: i + 1, title }))));
beforeEach(() => { open(); writeFileSync(join(dir, "calls"), ""); });
const failed = (...args: string[]) => {
  const p = Bun.spawnSync([join(ROOT, "maintainer/failed"), ...args], { env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, GH_REPO: "owner/repo", PAUSE: "0" } });
  return { code: p.exitCode, out: p.stdout.toString(), calls: readFileSync(join(dir, "calls"), "utf8") };
};

test("the first failure opens an issue", () => {
  open("failed: release on main");
  expect(failed("ci on main", "It broke.")).toEqual({ code: 0, out: "9\n", calls: "POST repos/owner/repo/issues title=failed: ci on main body=It broke. labels[]=pipeline\n" });
});
test("the next one comments on it", () => {
  open("failed: release on main", "failed: ci on main");
  expect(failed("ci on main", "It broke.")).toEqual({ code: 0, out: "2\n", calls: "POST repos/owner/repo/issues/2/comments body=Failed again. It broke.\n" });
});
test("one that works closes its own issue only, and none is no error", () => {
  open("failed: release on main", "failed: ci on main");
  expect(failed("--works", "ci on main", "Works.").calls).toBe("POST repos/owner/repo/issues/2/comments body=Works.\nPATCH repos/owner/repo/issues/2 state=closed\n");
  writeFileSync(join(dir, "calls"), "");
  open("failed: release on main");
  expect(failed("--works", "ci on main", "Works.")).toEqual({ code: 0, out: "", calls: "" });
});
test("issues that cannot be listed open no second one", () => {
  rmSync(join(dir, "issues"));
  expect(failed("ci on main", "It broke.")).toEqual({ code: 1, out: "", calls: "" });
});

test("failures.yml watches every workflow that runs on main", () => {
  const read = (f: string) => readFileSync(join(ROOT, ".github/workflows", f), "utf8");
  const watched = read("failures.yml").match(/workflows: \[(.*)\]/)![1]!.split(", ");
  const onMain = readdirSync(join(ROOT, ".github/workflows")).filter((f) => f !== "failures.yml")
    .map(read).filter((y) => /^  (push|schedule|issues|issue_comment|workflow_run|repository_dispatch):/m.test(y)).map((y) => y.match(/^name: (.*)$/m)![1]!);
  expect(watched.sort()).toEqual(onMain.sort());
});
