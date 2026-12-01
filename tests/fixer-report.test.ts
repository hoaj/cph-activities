// fixer/report: what an issue says about how the drift fixer ended, with a stand-in for gh.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FIXER = join(import.meta.dir, "../fixer");
let dir: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fixer-report-"));
  writeFileSync(join(dir, "gh"), `#!/bin/bash
cd "${dir}"
[ "$1 $2" = "\${FAIL:-}" ] && exit 1
if [ "$1 $2" = "issue view" ]; then cat labels; exit; fi
if [ "$1 $2" = "label list" ]; then cat labels; exit; fi
if [ "$1 $2" = "label create" ]; then echo "$3" >> labels; exit; fi
if [ "$1 $2" = "issue comment" ]; then cat >> comments; exit; fi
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
  Bun.spawnSync([join(FIXER, "report"), ...args], { env: { PATH: `${dir}:${process.env.PATH}`, GITHUB_REPOSITORY_OWNER: "owner", ...env } }).exitCode;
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
    expect(report("RESULT retry down", { FAIL: "issue view" })).toBe(1);
    expect(labels()).toBe("drift");
  });
  test("a pull request whose comment fails turns the run red", () => {
    expect(report("RESULT opened #12", { FAIL: "issue comment" })).toBe(1);
    expect(read("assigned")).toContain("+owner");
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
    rmSync(join(dir, "reason"));
    for (const w of ["", "other", "decision; id", "sk-ant-x"]) expect(stopped(w)).toBe(2);
    expect(existsSync(join(dir, "reason"))).toBe(false);
  });
});
