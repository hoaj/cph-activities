// fixer/report: what an issue says about how the drift fixer ended, with a stand-in for gh.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FIXER = join(import.meta.dir, "../fixer");
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fixer-report-"));
  writeFileSync(join(dir, "gh"), `#!/bin/bash
cd "${dir}"
[ "$1 $2 $4" = "\${FAIL:-}" ] && exit 1
if [ -n "\${FLAKY:-}" ] && [ "$(cat flaky 2>/dev/null | wc -l)" -lt 2 ]; then echo x >> flaky; exit 1; fi
[ "$1 $2" = "\${FAIL:-}" ] && exit 1
if [ "$1 $2" = "issue view" ]; then cat labels; exit; fi
if [ "$1 $2" = "label list" ]; then cat labels; exit; fi
[ "$1 $2 $3" = "\${FAIL:-}" ] && exit 1
if [ "$1 $2" = "label create" ]; then echo "$3" >> labels; exit; fi
if [ "$1 $2" = "issue comment" ]; then echo "$5" >> comments; exit; fi
shift 3
while [ $# -gt 0 ]; do
  case "$1" in
    --add-label) tr , '\\n' <<<"$2" >> labels; sort -u -o labels labels;;
    --remove-label) for l in \${2//,/ }; do grep -vxF "$l" labels > l2; mv l2 labels; done;;
    --add-assignee) echo "+$2" >> assigned;;
    --remove-assignee) echo "-$2" >> assigned;;
  esac
  shift 2
done
exit 0
`);
  chmodSync(join(dir, "gh"), 0o755);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => { for (const f of ["labels", "comments", "assigned"]) writeFileSync(join(dir, f), f === "labels" ? "drift\n" : ""); });

const read = (f: string) => readFileSync(join(dir, f), "utf8");
const labels = () => read("labels").trim().split("\n").sort().join(" ");
const run = (args: string[], env: Record<string, string> = {}) =>
  Bun.spawnSync([join(FIXER, "report"), ...args], { env: { PATH: `${dir}:${process.env.PATH}`, GITHUB_REPOSITORY_OWNER: "owner", PAUSE: "0", ...env } }).exitCode;
const report = (line: string, env?: Record<string, string>) => run(["7", line], env);

describe("report", () => {
  test("a pull request: green, labelled and assigned anew", () => {
    expect(report("RESULT opened #12")).toBe(0);
    expect(labels()).toBe("drift fixer-stopped");
    expect(read("comments")).toContain("The drift fixer opened #12 for you to read and merge.");
    expect(read("assigned")).toBe("-owner\n+owner\n");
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
    expect(read("comments")).toContain("It cannot read an answer here");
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
    expect(report("RESULT retry down", { FAIL: "issue view" })).toBe(3);
    expect(labels()).toBe("drift");
  });
  for (const call of ["issue comment", "issue edit --add-assignee", "issue edit --remove-assignee", "issue edit --remove-label"])
    for (const line of ["RESULT opened #12", "RESULT needs-you x", "RESULT blocked", "RESULT gave-up x"])
      test(`${line}, when ${call} keeps failing: told apart, and still one try`, () => {
        expect(report(line, { FAIL: call })).toBe(3);
        expect(labels()).toContain("fixer-stopped");
      });
  test("a label that can't be put on is told apart", () => expect(report("RESULT gave-up x", { FAIL: "issue edit --add-label" })).toBe(3));
  test("a call that fails twice is tried again", () => {
    rmSync(join(dir, "flaky"), { force: true });
    expect(report("RESULT opened #12", { FLAKY: "1" })).toBe(0);
    expect([labels(), read("assigned")]).toEqual(["drift fixer-stopped", "-owner\n+owner\n"]);
  });
  test("a site that blocks GitHub", () => {
    expect(report("RESULT blocked")).toBe(1);
    expect(labels()).toBe("drift fixer-stopped needs-you");
    expect(read("comments")).toContain("dailyCheck: false");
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
    expect(report("RESULT retry down", { FAIL: "issue comment" })).toBe(3);
    expect(labels()).toBe("drift fixer-stopped needs-you");
  });
  for (const line of ["RESULT skipped x", "RESULT retry down"])
    test(`${line}: an issue being tried again says nothing of how it ended before`, () => {
      writeFileSync(join(dir, "labels"), "drift\nneeds-you\nsite-cli-creator\n");
      report(line);
      expect(labels()).not.toMatch(/needs-you|site-cli-creator/);
    });
  test("a pull request's comment says when to remove the label", () => {
    report("RESULT opened #12");
    expect(read("comments")).toContain("If you close it instead, remove the label fixer-stopped");
  });
  for (const l of ["fixer-stopped", "needs-you", "site-cli-creator", "fixer-retry-1", "fixer-retry-2"])
    test(`says so when the label ${l} can't be made`, () => expect(run(["labels"], { FAIL: `label create ${l}` })).not.toBe(0));
  test("the comment links to the run", () => {
    report("RESULT gave-up x", { GITHUB_SERVER_URL: "https://g", GITHUB_REPOSITORY: "o/r", GITHUB_RUN_ID: "5" });
    expect(read("comments")).toContain("Run: https://g/o/r/actions/runs/5");
  });
  test("makes each label once", () => {
    expect(run(["labels"])).toBe(0);
    expect(run(["labels"])).toBe(0);
    expect(labels()).toBe("drift fixer-retry-1 fixer-retry-2 fixer-stopped needs-you site-cli-creator");
  });
});

describe("stopped", () => {
  const stopped = (word: string) => Bun.spawnSync([join(FIXER, "bin/stopped"), word], { env: { PATH: process.env.PATH!, HOME: dir } }).exitCode;
  test("takes the words of its list, and nothing else", () => {
    for (const w of ["site-cli-creator", "decision", "login", "captcha"]) { expect(stopped(w)).toBe(0); expect(read("reason")).toBe(`${w}\n`); }
    expect(stopped("none")).toBe(0);
    expect(read("reason")).toBe("");
    for (const w of ["", "other", "decision; id", "sk-ant-x"]) expect(stopped(w)).toBe(2);
    expect(read("reason")).toBe("");
  });
});
