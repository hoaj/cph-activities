// fixer/report and fixer/stop: what an issue says about how the drift fixer ended, with a stand-in for gh; and which
// issues the fixer takes (fixer/lib.sh).
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FIXER = join(import.meta.dir, "../fixer");
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fixer-report-"));
  // GitHub's REST API as gh api calls it; one file of labels stands for the repo's and the issue's. FAIL names a call as
  // "<method> <what>" (and a label made, "POST labels <name>").
  writeFileSync(join(dir, "gh"), `#!/bin/bash
cd "${dir}"
[ "$1" = api ] || exit 9
m=GET; p=; f=()
while [ $# -gt 0 ]; do
  case "$1" in
    api|--paginate) ;;
    -X) m="$2"; shift;;
    -f) f+=("$2"); shift;;
    --jq) shift;;
    *) p="$1";;
  esac
  shift
done
case "$p" in
  */issues/*/labels/*) k=issue-label;;
  */issues/*/labels) k=issue-labels;;
  */labels) k=labels;;
  */comments) k=comments;;
  */assignees) k=assignees;;
  */issues/*) k=issue;;
  *) exit 9;;
esac
case "\${FAIL:-}" in "$m $k"|"$m $k \${f[0]#name=}") exit 1;; esac
if [ -n "\${FLAKY:-}" ] && [ "$(cat flaky 2>/dev/null | wc -l)" -lt 2 ]; then echo x >> flaky; exit 1; fi
case "$m $k" in
  "PATCH issue") echo "\${f[0]}" >> state;;
  "GET labels"|"GET issue") cat labels;;
  "POST labels") echo "\${f[0]#name=}" >> labels;;
  "POST comments") echo "\${f[0]#body=}" >> comments;;
  "DELETE assignees") echo "-\${f[0]#assignees[]=}" >> assigned;;
  "POST assignees") echo "+\${f[0]#assignees[]=}" >> assigned;;
  "DELETE issue-label") grep -vxF "\${p##*/}" labels > l2; mv l2 labels;;
  "POST issue-labels") for x in "\${f[@]}"; do echo "\${x#labels[]=}"; done >> labels; sort -u -o labels labels;;
  *) exit 9;;
esac
exit 0
`);
  chmodSync(join(dir, "gh"), 0o755);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  writeFileSync(join(dir, "labels"), "drift\n");
  for (const f of ["comments", "assigned", "state"]) writeFileSync(join(dir, f), "");
});

const read = (f: string) => readFileSync(join(dir, f), "utf8");
const labels = () => read("labels").trim().split("\n").sort().join(" ");
const run = (args: string[], env: Record<string, string> = {}) =>
  Bun.spawnSync([join(FIXER, "report"), ...args], { env: { PATH: `${dir}:${process.env.PATH}`, GH_REPO: "owner/repo", PAUSE: "0", ...env } }).exitCode;
const report = (line: string, env?: Record<string, string>) => run(["7", line], env);

describe("report", () => {
  test("a pull request: green and labelled, but nobody assigned, since the fixer merges it", () => {
    expect(report("RESULT opened #12")).toBe(0);
    expect(labels()).toBe("drift fixer-stopped");
    expect(read("comments")).toContain("The drift fixer opened #12, and it passed the check against the live site.");
    expect(read("assigned")).toBe("");
  });
  test("merged: green, said on the issue, the fixer's own labels taken off, nobody assigned", () => {
    writeFileSync(join(dir, "labels"), "drift\nfixer-stopped\nfixer-working\n");
    expect(report("RESULT merged #12, released as v1.2.3")).toBe(0);
    expect(labels()).toBe("drift fixer-stopped");
    expect(read("comments")).toContain("The drift fixer merged #12, released as v1.2.3.");
    expect(read("assigned")).toBe("");
  });
  test("the generator's fault", () => {
    expect(report("RESULT generator the fault is there")).toBe(1);
    expect(labels()).toBe("drift fixer-stopped site-cli-creator");
    expect(read("assigned")).toContain("+owner");
  });
  test("something only the maintainer can do", () => {
    expect(report("RESULT needs-you a decision")).toBe(1);
    expect(labels()).toBe("drift fixer-stopped needs-you");
    expect(read("comments")).toContain("needs you: a decision.");
    expect(read("comments")).toContain("Answer with a comment here");
    expect(read("assigned")).toContain("+owner");
  });
  test("no fix, after one try", () => {
    expect(report("RESULT gave-up it does not pass")).toBe(1);
    expect(labels()).toBe("drift fixer-stopped");
    expect(read("assigned")).toContain("+owner");
  });
  test("skipped changes nothing", () => {
    expect(report("RESULT skipped already closed")).toBe(0);
    expect([labels(), read("comments"), read("assigned")]).toEqual(["drift", "", ""]);
  });
  test("an outage is tried three times, and then needs the maintainer", () => {
    expect(report("RESULT retry down")).toBe(1);
    expect([labels(), read("comments"), read("assigned")]).toEqual(["drift fixer-retry-1", "", ""]);
    expect(report("RESULT retry down")).toBe(1);
    expect([labels(), read("comments"), read("assigned")]).toEqual(["drift fixer-retry-2", "", ""]);
    expect(report("RESULT retry the disk is full")).toBe(1);
    expect(labels()).toBe("drift fixer-stopped needs-you");
    expect(read("comments")).toContain("The last time: the disk is full.");
    expect(read("assigned")).toContain("+owner");
  });
  test("an outage after the pull request was opened is tried again, not left stopped", () => {
    report("RESULT opened #3");
    expect(report("RESULT retry main moved on")).toBe(1);
    expect(labels()).toBe("drift fixer-retry-1");
    writeFileSync(join(dir, "labels"), "drift\nfixer-stopped\nfixer-retry-1\n");
    report("RESULT retry main moved on");
    expect(labels()).toBe("drift fixer-retry-2");
  });
  test("an outage in between ends the count", () => {
    report("RESULT retry down");
    report("RESULT opened #3");
    expect(labels()).toBe("drift fixer-stopped");
  });
  test("a new end replaces the labels of the one before", () => {
    report("RESULT needs-you a decision");
    report("RESULT generator there");
    expect(labels()).toBe("drift fixer-stopped site-cli-creator");
  });
  test("a line it doesn't know, or none, is an outage", () => {
    expect(report("")).toBe(1);
    expect(labels()).toBe("drift fixer-retry-1");
  });
  test("labels that can't be read are not counted as none", () => {
    expect(report("RESULT retry down", { FAIL: "GET issue" })).toBe(3);
    expect(labels()).toBe("drift");
  });
  for (const call of ["POST comments", "POST assignees", "DELETE assignees", "DELETE issue-label"])
    for (const line of ["RESULT opened #12", "RESULT needs-you x", "RESULT blocked", "RESULT gave-up x"]) {
      if (call.includes("assignees") && line.includes("opened")) continue; // nobody is assigned a pull request the fixer merges
      test(`${line}, when ${call} keeps failing: told apart, and still one try`, () => {
        writeFileSync(join(dir, "labels"), "drift\nfixer-working\n");
        expect(report(line, { FAIL: call })).toBe(3);
        expect(labels()).toContain("fixer-stopped");
      });
    }
  test("a label that can't be put on is told apart", () => expect(report("RESULT gave-up x", { FAIL: "POST issue-labels" })).toBe(3));
  test("a call that fails twice is tried again", () => {
    rmSync(join(dir, "flaky"), { force: true });
    expect(report("RESULT gave-up x", { FLAKY: "1" })).toBe(1);
    expect([labels(), read("assigned")]).toEqual(["drift fixer-stopped", "-owner\n+owner\n"]);
  });
  test("not on the fixer's machine: only the label, for the next daily check", () => {
    writeFileSync(join(dir, "labels"), "drift\nfixer-retry-1\n");
    expect(report("RESULT passes x")).toBe(0);
    expect([labels(), read("comments"), read("assigned"), read("state")]).toEqual(["drift fixer-passes", "", "", ""]);
  });
  test("found again: said, open, and the fixer's; an outage then keeps the label", () => {
    writeFileSync(join(dir, "labels"), "drift\nfixer-passes\n");
    expect(report("RESULT again")).toBe(0);
    expect([labels(), read("state"), read("assigned")]).toEqual(["drift fixer-seen-again", "state=open\n", ""]);
    expect(read("comments")).toContain("found this again");
    report("RESULT retry down");
    expect(labels()).toBe("drift fixer-retry-1 fixer-seen-again");
    report("RESULT needs-you x");
    expect(labels()).toBe("drift fixer-seen-again fixer-stopped needs-you"); // so that an answer does not send it back to waiting
  });
  test("the daily check passes: closed, and marked so that it can be opened again", () => {
    writeFileSync(join(dir, "labels"), "drift\nfixer-seen-again\nfixer-stopped\nneeds-you\n");
    expect(report("RESULT green")).toBe(0);
    expect([labels(), read("state")]).toEqual(["drift fixer-passes", "state=closed\n"]);
  });
  test("a site that blocks GitHub", () => {
    expect(report("RESULT blocked")).toBe(0);
    expect(labels()).toBe("drift fixer-stopped needs-you");
    expect(read("comments")).toContain("dailyCheck: false");
    expect(read("comments")).toContain('transport: "browser"');
    expect(read("comments")).not.toContain("try again");
    expect(read("assigned")).toContain("+owner");
  });
  test("a run in between that was not an outage ends the count", () => {
    report("RESULT retry down");
    report("RESULT retry down");
    expect(report("RESULT skipped a pull request is open")).toBe(0);
    expect(labels()).toBe("drift");
  });
  test("a third outage that can't be told ends it all the same", () => {
    for (const _ of [1, 2]) report("RESULT retry down");
    expect(report("RESULT retry down", { FAIL: "POST comments" })).toBe(3);
    expect(labels()).toBe("drift fixer-stopped needs-you");
  });
  for (const line of ["RESULT skipped x", "RESULT retry down"])
    test(`${line}: an issue being tried again says nothing of how it ended before`, () => {
      writeFileSync(join(dir, "labels"), "drift\nneeds-you\nsite-cli-creator\n");
      report(line);
      expect(labels()).not.toMatch(/needs-you|site-cli-creator/);
    });
  for (const l of ["fixer-stopped", "needs-you", "site-cli-creator", "fixer-retry-1", "fixer-retry-2", "fixer-working", "fixer-passes", "fixer-seen-again"])
    test(`says so when the label ${l} can't be made`, () => expect(run(["labels"], { FAIL: `POST labels ${l}` })).not.toBe(0));
  test("the comment links to the run", () => {
    report("RESULT gave-up x", { GITHUB_SERVER_URL: "https://g", GITHUB_REPOSITORY: "o/r", GITHUB_RUN_ID: "5" });
    expect(read("comments")).toContain("Run: https://g/o/r/actions/runs/5");
  });
  test("makes each label once", () => {
    expect(run(["labels"])).toBe(0);
    expect(run(["labels"])).toBe(0);
    expect(labels()).toBe("drift fixer-passes fixer-retry-1 fixer-retry-2 fixer-seen-again fixer-stopped fixer-working needs-you site-cli-creator");
  });
  for (const line of ["RESULT opened #12", "RESULT needs-you x", "RESULT gave-up x", "RESULT skipped x", "RESULT retry down"])
    test(`${line}: the issue is no longer being worked on`, () => {
      writeFileSync(join(dir, "labels"), "drift\nfixer-working\n");
      report(line);
      expect(labels()).not.toContain("fixer-working");
    });
  test("no run line when the run is not known", () => {
    report("RESULT gave-up x");
    expect(read("comments")).not.toContain("Run:");
  });
  test("a run given by RUN_URL", () => {
    report("RESULT gave-up x", { RUN_URL: "https://claude.ai/code/session_1" });
    expect(read("comments")).toContain("Run: https://claude.ai/code/session_1");
  });
});

describe("stop", () => {
  const stop = (n: string, word: string) =>
    Bun.spawnSync([join(FIXER, "stop"), n, word], { env: { PATH: `${dir}:${process.env.PATH}`, HOME: dir, GH_REPO: "owner/repo", PAUSE: "0" } }).exitCode;
  const handOut = (n: string) => { mkdirSync(join(dir, ".drift-fixer", n), { recursive: true }); writeFileSync(join(dir, ".drift-fixer", n, "base"), "abc\n"); };
  test("each word of its list is relayed, and ends the issue as fix-issue did", () => {
    const ends: [string, string, string][] = [
      ["site-cli-creator", "drift fixer-stopped site-cli-creator", "the code that site-cli-creator generates"],
      ["decision", "drift fixer-stopped needs-you", "needs a decision from you"],
      ["login", "drift fixer-stopped needs-you", "needs a sign-in on the site"],
      ["captcha", "drift fixer-stopped needs-you", "asks for a captcha"],
      ["review", "drift fixer-stopped needs-you", "review of the fix found a critical problem"],
      ["gave-up", "drift fixer-stopped", "Claude opened no pull request"],
    ];
    for (const [word, after, says] of ends) {
      handOut("7");
      writeFileSync(join(dir, "labels"), "drift\nfixer-working\n");
      writeFileSync(join(dir, "comments"), "");
      expect(stop("7", word)).toBe(0);
      // the routine leaves one comment, and changes no label: drift-fixer-report.yml hands the line to report
      const left = read("comments").trim();
      expect(left).toStartWith("drift-fixer: RESULT ");
      expect(left).toContain(says);
      expect(labels()).toBe("drift fixer-working");
      writeFileSync(join(dir, "comments"), "");
      report(left.replace(/^drift-fixer: /, ""));
      expect(labels()).toBe(after);
      expect(read("comments")).toContain(says);
    }
  });
  test("an outage is tried again, without a comment", () => {
    handOut("7");
    expect(stop("7", "outage")).toBe(0);
    const left = read("comments").trim();
    expect(left).toStartWith("drift-fixer: RESULT retry");
    writeFileSync(join(dir, "comments"), "");
    report(left.replace(/^drift-fixer: /, ""));
    expect([labels(), read("comments")]).toEqual(["drift fixer-retry-1", ""]);
  });
  test("ends an issue once", () => {
    handOut("7");
    expect(stop("7", "decision")).toBe(0);
    expect(stop("7", "gave-up")).toBe(2);
    expect(read("comments").trim().split("\n")).toHaveLength(1);
  });
  test("takes nothing else, and only an issue next handed out", () => {
    handOut("7");
    for (const w of ["", "other", "decision; id", "sk-ant-x", "none"]) expect(stop("7", w)).toBe(2);
    expect(stop("8", "decision")).toBe(2);
    expect(stop("7; x", "decision")).toBe(2);
    expect([labels(), read("comments")]).toEqual(["drift", ""]);
  });
});

describe("relay", () => {
  const relay = (...a: string[]) => Bun.spawnSync([join(FIXER, "relay"), ...a], { env: { PATH: `${dir}:${process.env.PATH}`, GH_REPO: "owner/repo", PAUSE: "0" } }).exitCode;
  test("one comment, which drift-fixer-report.yml knows by its start", () => {
    expect(relay("7", "RESULT gave-up x")).toBe(0);
    expect(read("comments")).toBe("drift-fixer: RESULT gave-up x\n");
  });
  test("nothing but an issue and a RESULT line", () => {
    for (const a of [["x", "RESULT gave-up x"], ["7", "gave-up x"], ["7"]]) expect(relay(...a)).toBe(2);
    expect(read("comments")).toBe("");
  });
  test("told apart when GitHub does not take it", () => {
    const failing = Bun.spawnSync([join(FIXER, "relay"), "7", "RESULT gave-up x"], { env: { PATH: `${dir}:${process.env.PATH}`, GH_REPO: "owner/repo", PAUSE: "0", FAIL: "POST comments" } });
    expect(failing.exitCode).toBe(3);
  });
});

describe("kind_of", () => {
  const kind = (title: string, labels: string) => {
    const p = Bun.spawnSync(["bash", "-c", `. "${FIXER}/lib.sh"; kind_of "$1" "$2"; echo "$? $kind $skill $failure"`, "_", title, labels]);
    return p.stdout.toString().trim();
  };
  test("a Fingerprint with the label drift", () => {
    expect(kind("cph-activities:vega:listEvents:zod:data[].start:invalid_type", "drift")).toBe("0 drift vega");
    expect(kind("cph-activities:vega:listEvents:zod:data[].start:invalid_type", "bug")).toBe("1");
  });
  test("a failed daily check, and the blocked one it leaves to the maintainer", () => {
    expect(kind("check: cph-activities:dmi: the daily check failed (timeout)", "bug")).toBe("0 check dmi timeout");
    expect(kind("check: cph-activities:absalon: the daily check failed (blocked)", "bug")).toBe("2 check absalon blocked");
  });
  test("no title the shell could misread", () => {
    for (const t of ["cph-activities:vega:x`id`", "cph-activities:vega:$(id)", "cph-activities:vega:a;b", "other:vega:x", "bug: cph-activities:vega:bug:x"])
      expect(kind(t, "drift")).toBe("1");
  });
});
