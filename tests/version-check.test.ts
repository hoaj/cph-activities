import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { versionCheck } from "../scripts/version-check";

const CHECK = join(import.meta.dir, "..", "scripts", "version-check.ts");
const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

function git(root: string, ...args: string[]) {
  // Neutralise the developer's global config (signing, hooks) so commits always succeed.
  const config = ["user.name=t", "user.email=t@example.com", "commit.gpgsign=false", "core.hooksPath=/dev/null"];
  const p = Bun.spawnSync(["git", ...config.flatMap((c) => ["-c", c]), ...args], { cwd: root });
  if (p.exitCode !== 0) throw new Error(p.stderr.toString());
}

function setManifest(root: string, version: string) {
  mkdirSync(join(root, ".claude-plugin"), { recursive: true });
  writeFileSync(join(root, ".claude-plugin/plugin.json"), JSON.stringify({ name: "demo", version }));
}

/** A repo whose main has `mainVersion` (or no manifest), checked out on a PR branch at `headVersion`. */
function repo(mainVersion: string | null, headVersion: string): string {
  const root = mkdtempSync(join(tmpdir(), "version-check-"));
  roots.push(root);
  git(root, "init", "-q", "-b", "main");
  writeFileSync(join(root, "README.md"), "demo\n");
  if (mainVersion) setManifest(root, mainVersion);
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "main");
  git(root, "checkout", "-q", "-b", "pr");
  setManifest(root, headVersion);
  git(root, "add", ".");
  git(root, "commit", "-q", "--allow-empty", "-m", "pr");
  return root;
}

test("passes when the version is main's", () => {
  expect(versionCheck(repo("0.2.0", "0.2.0"), "main")).toEqual({ ok: true, message: "version 0.2.0 is unchanged" });
});

test("fails when the branch changes the version, up or down, and says what to do", () => {
  for (const head of ["0.3.0", "0.1.9"]) {
    const r = versionCheck(repo("0.2.0", head), "main");
    expect(r.ok).toBe(false);
    expect(r.message).toContain(`changes the version from 0.2.0 to ${head}: leave it at 0.2.0`);
  }
});

test("a release on main after the branch left it does not count", () => {
  const root = repo("0.2.0", "0.2.0");
  git(root, "checkout", "-q", "main");
  setManifest(root, "0.3.0");
  git(root, "commit", "-q", "-am", "release");
  git(root, "checkout", "-q", "pr");
  expect(versionCheck(root, "main").ok).toBe(true);
});

test("passes when main has no manifest yet", () => {
  expect(versionCheck(repo(null, "0.1.0"), "main")).toEqual({ ok: true, message: "main has no version yet: 0.1.0 is the first" });
});

test("fails loudly when the base ref is missing", () => {
  const r = versionCheck(repo("0.1.0", "0.1.0"), "origin/main");
  expect(r.ok).toBe(false);
  expect(r.message).toContain("no common commit with origin/main");
});

test("CLI exits 0 or 1 with the message", () => {
  const ok = Bun.spawnSync([process.execPath, CHECK, "main", "--root", repo("0.1.0", "0.1.0")]);
  expect(ok.exitCode).toBe(0);
  expect(ok.stdout.toString()).toContain("version-check: version 0.1.0 is unchanged");
  const bumped = Bun.spawnSync([process.execPath, CHECK, "--root", repo("0.1.0", "0.1.1"), "main"]);
  expect(bumped.exitCode).toBe(1);
  expect(bumped.stderr.toString()).toContain("undo the bump");
});
