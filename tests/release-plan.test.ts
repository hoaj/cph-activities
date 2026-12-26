import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { releasePlan } from "../scripts/release-plan";
import { MANIFESTS } from "../scripts/versions";

const PLAN = join(import.meta.dir, "..", "scripts", "release-plan.ts");
const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

function git(root: string, ...args: string[]) {
  // Neutralise the developer's global config (signing, hooks) so commits always succeed.
  const config = ["user.name=t", "user.email=t@example.com", "commit.gpgsign=false", "tag.gpgsign=false", "core.hooksPath=/dev/null"];
  const p = Bun.spawnSync(["git", ...config.flatMap((c) => ["-c", c]), ...args], { cwd: root });
  if (p.exitCode !== 0) throw new Error(p.stderr.toString());
}
const write = (root: string, file: string, text = "changed\n") => {
  mkdirSync(join(root, file, ".."), { recursive: true });
  writeFileSync(join(root, file), text);
};

/** A plugin released as 0.2.0, with `change` committed since; `prefix` is its folder in the repo. */
function since(change: (root: string) => void, prefix = "", tag = "v0.2.0"): string {
  const top = mkdtempSync(join(tmpdir(), "release-plan-"));
  roots.push(top);
  const root = join(top, prefix);
  git(top, "init", "-q", "-b", "main");
  write(root, ".claude-plugin/plugin.json", JSON.stringify({ name: "demo", version: "0.2.0" }));
  write(root, "skills/a/cli/src/day.ts", "export const day = 1;\n".repeat(20));
  git(top, "add", "-A");
  git(top, "commit", "-q", "-m", "release");
  if (tag) git(top, "tag", tag);
  change(root);
  git(top, "add", "-A");
  git(top, "commit", "-q", "--allow-empty", "-m", "change");
  return root;
}
const after = (files: string[], prefix?: string) => releasePlan(since((root) => files.forEach((f) => write(root, f)), prefix));
const none = { action: "none" } as const;
const patch = { action: "bump", level: "patch" } as const;

test("nothing changed since the release, or only what no release holds: none", () => {
  expect(after([])).toEqual(none);
  expect(after(["tests/x.test.ts", "tests/.hidden", "scripts/a/områder.ts", "skills/a/cli/tests/fixtures/x.html", ".github/workflows/ci.yml", ".github/workflows/drift-check.yml", ".github/workflows/shop-ci.yml"])).toEqual(none);
  expect(after(["server/src/app.ts", "server/cities/kbh/områder.json", "GLOSSARY.md", "README.md"])).toEqual(none);
});

test("one other file, or one that only looks alike: a patch", () => {
  for (const file of ["skills/a/cli/src/day.ts", "skills/a/cli/src/tests/x.ts", "skills/a/tests/x.ts", "skills/a/SKILL.md", "skills/a/README.md", ".github/workflows/release.yml", ".github/workflows.yml", "testsuite/x.ts", "scripts.ts", "scripts/versions.ts", "serverless/x.ts", "GLOSSARY.md.bak"]) {
    expect([file, after(["tests/x.test.ts", file])]).toEqual([file, patch]);
  }
});

test("a file moved out of skills/ counts", () => {
  expect(releasePlan(since((root) => {
    mkdirSync(join(root, "scripts"));
    git(root, "mv", "skills/a/cli/src/day.ts", "scripts/day.ts");
  }))).toEqual(patch);
});

test("a new skill: a minor", () => {
  expect(after(["skills/b/cli/src/site.ts", "skills/a/cli/src/day.ts"])).toEqual({ action: "bump", level: "minor" });
});

test("a version without a tag is released as it is: an earlier run did not get to it", () => {
  const pins = (root: string, skill: string) => {
    for (const f of MANIFESTS) write(root, f, '{"version": "0.2.0"}');
    write(root, "skills/a/SKILL.md", `<!-- version: ${skill} -->\n`);
    write(root, "skills/a/cli/package.json", `{"version": "${skill}"}`);
    write(root, "skills/a/cli/src/site.ts", `export default {\n  version: "${skill}",\n};\n`);
  };
  expect(releasePlan(since((root) => pins(root, "0.2.0"), "", ""))).toEqual({ action: "release" });
  // a skill merged with the version before: a release as it is would leave it looking in a release that lacks it
  expect(releasePlan(since((root) => pins(root, "0.1.0"), "", ""))).toEqual({ action: "bump", level: "minor" });
});

test("in a folder of its repo: its own files count, and its tag carries its name", () => {
  const plan = (files: string[]) => releasePlan(since((root) => files.forEach((f) => write(root, f)), "plugins/shop", "shop-v0.2.0"), "shop-v");
  expect(plan(["tests/x.test.ts", "../other/skills/b/cli/src/site.ts"])).toEqual(none);
  expect(plan(["../../.github/workflows/shop-release.yml"])).toEqual(patch);
  expect(plan(["skills/b/cli/src/site.ts"])).toEqual({ action: "bump", level: "minor" });
});

test("CLI prints the action and the level", () => {
  const p = Bun.spawnSync([process.execPath, PLAN, "--root", since((root) => write(root, "skills/a/SKILL.md")), "--tag-prefix", "v"]);
  expect(p.stdout.toString()).toBe("bump patch\n");
});
