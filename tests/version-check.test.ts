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

test("passes when the PR's version is above main's", () => {
  const r = versionCheck(repo("0.9.0", "0.10.0"), "main");
  expect(r).toEqual({ ok: true, message: "version 0.10.0 is above main's 0.9.0" });
});

test("fails when the PR's version equals main's", () => {
  const r = versionCheck(repo("0.2.0", "0.2.0"), "main");
  expect(r.ok).toBe(false);
  expect(r.message).toContain("version 0.2.0 is not above main's 0.2.0");
  expect(r.message).toContain("bun run bump");
});

test("fails when the PR's version is below main's", () => {
  expect(versionCheck(repo("0.3.0", "0.2.9"), "main").ok).toBe(false);
});

test("passes when main has no manifest yet", () => {
  const r = versionCheck(repo(null, "0.1.0"), "main");
  expect(r.ok).toBe(true);
  expect(r.message).toContain("is the first");
});

test("fails loudly when the base ref is missing", () => {
  const r = versionCheck(repo("0.1.0", "0.1.1"), "origin/main");
  expect(r.ok).toBe(false);
  expect(r.message).toContain("base ref origin/main not found");
});

test("reads main's manifest from the plugin's folder when the plugin is not the repo root", () => {
  const root = mkdtempSync(join(tmpdir(), "version-check-"));
  roots.push(root);
  const plugin = join(root, "plugins", "demo");
  git(root, "init", "-q", "-b", "main");
  setManifest(root, "9.9.9"); // another plugin's manifest at the repo root must not count
  setManifest(plugin, "0.3.0");
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "main");
  git(root, "checkout", "-q", "-b", "pr");
  setManifest(plugin, "0.3.1");
  git(root, "commit", "-q", "-am", "pr");
  expect(versionCheck(plugin, "main")).toEqual({ ok: true, message: "version 0.3.1 is above main's 0.3.0" });
});

/** A repo with a skill and a server on main, and a PR branch at the same version that made `change`. */
function unbumped(change: (root: string) => void): string {
  const root = repo("0.2.0", "0.2.0");
  git(root, "checkout", "-q", "main");
  for (const [file, text] of [["skills/a/cli/src/day.ts", "export const day = 1;\n".repeat(20)], ["server/src/app.ts", "app\n"], ["GLOSSARY.md", "words\n"]] as const) {
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  git(root, "add", ".");
  git(root, "commit", "-q", "-m", "files");
  git(root, "checkout", "-q", "-B", "pr");
  change(root);
  git(root, "add", "-A");
  git(root, "commit", "-q", "--allow-empty", "-m", "change");
  return root;
}
const write = (root: string, file: string) => {
  mkdirSync(join(root, file, ".."), { recursive: true });
  writeFileSync(join(root, file), "changed\n");
};

test("a PR that changes only server/, GLOSSARY.md or README.md needs no bump", () => {
  const r = versionCheck(
    unbumped((root) => ["server/src/app.ts", "server/data/områder.json", "GLOSSARY.md", "README.md"].forEach((f) => write(root, f))),
    "main",
  );
  expect(r).toEqual({ ok: true, message: "only server/, GLOSSARY.md, README.md changed: version 0.2.0 needs no bump" });
});

test("one other file, a look-alike path or a nested README needs the bump", () => {
  for (const file of ["skills/a/cli/src/day.ts", "scripts/x.ts", "serverless/x.ts", "server.ts", "skills/a/README.md", "GLOSSARY.md.bak", ".dockerignore"]) {
    const r = versionCheck(unbumped((root) => ["server/src/app.ts", file].forEach((f) => write(root, f))), "main");
    expect([file, r.ok]).toEqual([file, false]);
  }
});

test("a file moved out of skills/ into server/ needs the bump", () => {
  const root = unbumped((r) => {
    git(r, "mv", "skills/a/cli/src/day.ts", "server/src/day.ts");
  });
  expect(versionCheck(root, "main").ok).toBe(false);
});

test("a PR that changes nothing needs the bump", () => {
  expect(versionCheck(unbumped(() => {}), "main").ok).toBe(false);
});

test("what main changed after the branch left it does not count", () => {
  const root = unbumped((r) => write(r, "server/src/app.ts"));
  git(root, "checkout", "-q", "main");
  write(root, "skills/a/cli/src/day.ts");
  setManifest(root, "0.3.0");
  git(root, "commit", "-q", "-am", "release");
  git(root, "checkout", "-q", "pr");
  expect(versionCheck(root, "main").ok).toBe(true);
});

test("CLI exits 0 or 1 with the message", () => {
  const ok = Bun.spawnSync([process.execPath, CHECK, "main", "--root", repo("0.1.0", "0.1.1")]);
  expect(ok.exitCode).toBe(0);
  expect(ok.stdout.toString()).toContain("version-check: version 0.1.1 is above main's 0.1.0");
  const stale = Bun.spawnSync([process.execPath, CHECK, "--root", repo("0.1.1", "0.1.1"), "main"]);
  expect(stale.exitCode).toBe(1);
  expect(stale.stderr.toString()).toContain("is not above main's 0.1.1");
});
