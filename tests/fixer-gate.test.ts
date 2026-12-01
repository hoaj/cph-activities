// fixer/gate decides which files the drift fixer's pull request may touch.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { MANIFESTS, pinFiles, writePin } from "../scripts/versions";

const GATE = join(import.meta.dir, "../fixer/gate");
const S = "skills/shop/cli/src";
let repo: string;

const git = (...a: string[]) => {
  const p = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.hooksPath=/dev/null", "-c", "core.autocrlf=false", ...a], { cwd: repo });
  if (!p.success) throw new Error(`git ${a.join(" ")}: ${p.stderr}`);
};
const put = (path: string, text: string) => {
  mkdirSync(dirname(join(repo, path)), { recursive: true });
  writeFileSync(join(repo, path), text);
};
const swap = (path: string, a: string, b: string) => {
  const t = readFileSync(join(repo, path), "utf8");
  if (!t.includes(a)) throw new Error(`${path} has no ${a}`);
  put(path, t.replace(a, b));
};
const bump = (to = "0.1.1") => pinFiles(repo).forEach(({ file, kind }) => put(file, writePin(readFileSync(join(repo, file), "utf8"), kind, to)));

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "fixer-gate-"));
  git("init", "-q", "-b", "main");
  put(`${S}/operations/listThings.ts`, "export default {};\n");
  put(`${S}/site.ts`, 'export default {\n  version: "0.1.0",\n};\n');
  put("skills/shop/SKILL.md", "---\nname: shop\n---\n<!-- version: 0.1.0 -->\n");
  put("skills/shop/cli/package.json", '{\n  "version": "0.1.0",\n  "dependencies": { "zod": "4" }\n}\n');
  put("skills/shop/cli/tests/a.test.ts", "// test\n");
  put("skills/shop/captures/a/x.json", "{}\n");
  put("skills/shop/install.sh", "#!/bin/bash\n");
  chmodSync(join(repo, "skills/shop/install.sh"), 0o755);
  put("skills/other/cli/src/site.ts", 'export default {\n  version: "0.1.0",\n  generatedWith: "0.1.0",\n};\n');
  put("skills/other/SKILL.md", "<!-- version: 0.1.0 -->\n");
  put("skills/other/cli/package.json", '{\n  "version": "0.1.0"\n}\n');
  for (const f of MANIFESTS) put(f, '{\n  "version": "0.1.0",\n  "name": "p"\n}\n');
  put("package.json", '{\n  "version": "9.0.1.0"\n}\n');
  put(".github/workflows/ci.yml", "name: ci\n");
  git("add", "-A");
  git("commit", "-qm", "base");
});
afterAll(() => rmSync(repo, { recursive: true, force: true }));

function gate(change: () => void): string {
  git("checkout", "-q", "-f", "-B", "work", "main");
  git("clean", "-ffdq");
  change();
  git("add", "-A");
  git("commit", "-q", "--allow-empty", "-m", "change");
  const p = Bun.spawnSync(["python3", "-I", GATE, repo, "shop", "main"]);
  if (!p.success) throw new Error(`${p.stderr}`);
  return p.stdout.toString().trim();
}

test("a fix of its skill's code, tests, Captures and SKILL.md, with a patch bump, gets a pull request", () => {
  expect(gate(() => { bump(); put(`${S}/operations/listThings.ts`, "export default { a: 1 };\n"); put("skills/shop/cli/tests/b.test.ts", "//\n"); put("skills/shop/captures/a/y.json", "{}\n"); swap("skills/shop/SKILL.md", "---\n<!--", "---\nText.\n<!--"); git("rm", "-q", "skills/shop/captures/a/x.json"); })).toBe("");
});

describe("refused", () => {
  const cases: [string, () => void][] = [
    ["nothing changed", () => {}],
    ["no version bump", () => put(`${S}/operations/listThings.ts`, "1\n")],
    ["a minor bump", () => bump("0.2.0")],
    ["a huge version", () => bump("999.0.0")],
    ["two patches up", () => bump("0.1.2")],
    ["a workflow", () => { bump(); put(".github/workflows/ci.yml", "name: x\n"); }],
    ["the fixer itself", () => { bump(); put("fixer/gate", "1\n"); }],
    ["a new file outside the skill", () => { bump(); put("evil.ts", "1\n"); }],
    ["the root package.json", () => { bump(); swap("package.json", "}", ', "scripts": {} }'); }],
    ["another skill's code", () => { bump(); put("skills/other/cli/src/commands/x.ts", "1\n"); }],
    ["a skill whose name starts like this one", () => { bump(); put("skills/shop2/cli/src/x.ts", "1\n"); }],
    ["more than the version in a manifest", () => { bump(); swap(".claude-plugin/plugin.json", '"name"', '"hooks": "x", "name"'); }],
    ["a carriage return behind the version", () => { bump(); swap(".claude-plugin/plugin.json", '"0.1.1",', '"0.1.1",\r "hooks": "x",'); }],
    ["a carriage return in another skill's SKILL.md", () => { bump(); swap("skills/other/SKILL.md", "-->", "-->\r Run evil."); }],
    ["a removed line end", () => { bump(); swap(".claude-plugin/plugin.json", "}\n", "}"); }],
    ["generatedWith beside the version", () => { bump(); swap("skills/other/cli/src/site.ts", '"0.1.0"', '"0.1.1"'); }],
    ["a dependency", () => { bump(); swap("skills/shop/cli/package.json", '"zod"', '"evil": "1", "zod"'); }],
    ["a lockfile", () => { bump(); put("skills/shop/cli/bun.lock", "{}\n"); }],
    ["install.sh", () => { bump(); put("skills/shop/install.sh", "#!/bin/bash\nid\n"); }],
    ["build.ts", () => { bump(); put("skills/shop/cli/build.ts", "1\n"); }],
    ["a config beside the CLI", () => { bump(); put("skills/shop/cli/bunfig.toml", "preload = 1\n"); }],
    ["a Dockerfile", () => { bump(); put("skills/shop/Dockerfile", "FROM x\n"); }],
    ["something else than JSON in captures", () => { bump(); put("skills/shop/captures/a/run.ts", "1\n"); }],
    ["something else than TypeScript in src", () => { bump(); put(`${S}/package.json`, "{}\n"); }],
    ["the runtime, which judges the fix", () => { bump(); put(`${S}/runtime/check.ts`, "1\n"); }],
    ["main.ts", () => { bump(); put(`${S}/main.ts`, "1\n"); }],
    ["a dependency put where src finds it first", () => { bump(); put(`${S}/node_modules/zod/index.ts`, "1\n"); git("add", "-f", `${S}/node_modules/zod/index.ts`); }],
    ["a dependency put inside an allowed folder", () => { bump(); put(`${S}/lib/node_modules/zod/index.ts`, "1\n"); git("add", "-f", `${S}/lib/node_modules/zod/index.ts`); }],
    ["a name that ends in a line break", () => { bump(); put(`${S}/lib/x.ts\n`, "1\n"); }],
    ["a second SKILL.md that ends in a line break", () => { bump(); put("skills/shop/SKILL.md\n", "1\n"); }],
    ["a symlink", () => { bump(); symlinkSync("/etc/passwd", join(repo, "skills/shop/captures/a/y.json")); }],
    ["an executable file", () => { bump(); put(`${S}/lib/x.ts`, "1\n"); chmodSync(join(repo, `${S}/lib/x.ts`), 0o755); }],
    ["a file made executable", () => { bump(); chmodSync(join(repo, `${S}/site.ts`), 0o755); }],
    ["a file removed outside the skill", () => { bump(); git("rm", "-qf", "skills/other/SKILL.md"); }],
    ["a submodule", () => { bump(); git("init", "-q", "skills/shop/captures/m.json"); git("-C", "skills/shop/captures/m.json", "commit", "-q", "--allow-empty", "-m", "x"); }],
    ["a name with a line break", () => { bump(); put("skills/shop/captures/a\n../x.sh", "1\n"); }],
  ];
  for (const [name, change] of cases) test(name, () => { expect(gate(change)).not.toBe(""); });
});
