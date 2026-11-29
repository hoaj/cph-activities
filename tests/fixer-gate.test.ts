// fixer/gate decides what the drift fixer may merge with nobody looking.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const GATE = join(import.meta.dir, "../fixer/gate");
const S = "skills/shop/cli/src";
const OP = `${S}/operations/listThings.ts`;
const CMD = `${S}/commands/thing-list.ts`;
let repo: string;

const git = (...a: string[]) => {
  const p = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.hooksPath=/dev/null", ...a], { cwd: repo });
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

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "fixer-gate-"));
  git("init", "-q", "-b", "main");
  put(OP, 'import { z } from "zod";\nexport default { response: z.object({\n  heading: z.string(),\n  price: z.string().nullish(),\n}) };\n');
  put(CMD, "export default (e) => ({\n  title: e.heading,\n});\n");
  put(`${S}/site.ts`, 'export default {\n  version: "0.1.0",\n  never: ["POST /*"],\n};\n');
  put(`${S}/runtime/call.ts`, "// runtime\n");
  put("skills/shop/SKILL.md", "---\nname: shop\n---\n<!-- version: 0.1.0 -->\n\n# shop\n");
  put("skills/shop/cli/package.json", '{\n  "version": "0.1.0",\n  "dependencies": { "zod": "4" }\n}\n');
  put("skills/shop/cli/tests/a.test.ts", "// test\n");
  put("skills/shop/install.sh", "#!/bin/bash\n");
  chmodSync(join(repo, "skills/shop/install.sh"), 0o755);
  put("skills/shop/captures/a/x.json", "{}\n");
  put("skills/other/cli/src/site.ts", 'export default {\n  version: "0.1.0",\n};\n');
  put(".claude-plugin/plugin.json", '{\n  "version": "0.1.0",\n  "name": "p"\n}\n');
  put(".github/workflows/ci.yml", "name: ci\n");
  git("add", "-A");
  git("commit", "-qm", "base");
});
afterAll(() => rmSync(repo, { recursive: true, force: true }));

const bump = () => {
  for (const f of [`${S}/site.ts`, "skills/other/cli/src/site.ts", ".claude-plugin/plugin.json", "skills/shop/cli/package.json", "skills/shop/SKILL.md"]) swap(f, "0.1.0", "0.1.1");
};
const fix = () => {
  swap(OP, "heading: z.string()", "title: z.string()");
  swap(CMD, "e.heading", "e.title");
};
function gate(change: () => void): string {
  git("checkout", "-q", "-B", "work", "main");
  change();
  git("add", "-A");
  git("commit", "-q", "--allow-empty", "-m", "change");
  const p = Bun.spawnSync(["python3", "-I", GATE, repo, "shop", "main"]);
  if (!p.success) throw new Error(`${p.stderr}`);
  return p.stdout.toString().trim();
}

test("a renamed field, its Capture, a new test and the version pins are merged unattended", () => {
  expect(gate(() => { fix(); bump(); put("skills/shop/captures/a/x.json", '{"title": 1}\n'); put("skills/shop/cli/tests/b.test.ts", "// new\n"); })).toBe("");
});

describe("refused", () => {
  const cases: [string, () => void][] = [
    ["nothing changed", () => {}],
    ["a workflow", () => put(".github/workflows/ci.yml", "name: x\n")],
    ["a new file outside the skill", () => put("evil.ts", "1\n")],
    ["another skill", () => put("skills/other/cli/src/commands/x.ts", "1\n")],
    ["a skill whose name starts like this one", () => put("skills/shop2/cli/src/commands/x.ts", "1\n")],
    ["more than the version in a manifest", () => swap(".claude-plugin/plugin.json", '"0.1.0",', '"0.1.1", "hooks": "x",')],
    ["a line added beside the version", () => swap(".claude-plugin/plugin.json", '"0.1.0",\n', '"0.1.1",\n  "version": "0.1.2",\n')],
    ["a dependency", () => swap("skills/shop/cli/package.json", '"zod"', '"evil": "1", "zod"')],
    ["install.sh", () => put("skills/shop/install.sh", "#!/bin/bash\nid\n")],
    ["build.ts", () => put("skills/shop/cli/build.ts", "1\n")],
    ["a symlink", () => symlinkSync("/etc/passwd", join(repo, "skills/shop/captures/a/y.json"))],
    ["an executable file", () => { put(`${S}/lib/x.ts`, "1\n"); chmodSync(join(repo, `${S}/lib/x.ts`), 0o755); }],
    ["a file made executable", () => chmodSync(join(repo, OP), 0o755)],
  ];
  for (const [name, change] of cases) test(name, () => { expect(gate(change)).toMatch(/^refuse /m); });
});

describe("left to the maintainer", () => {
  const cases: [string, () => void][] = [
    ["a field made optional", () => swap(OP, "heading: z.string()", "heading: z.string().optional()")],
    ["a field made any", () => swap(OP, "z.string(),", "z.any(),")],
    ["a fallback value in a command", () => swap(CMD, "e.heading", 'e.heading ?? ""')],
    ["an optional chain in a command", () => swap(CMD, "e.heading", "e?.heading")],
    ["a field dropped", () => swap(OP, "  heading: z.string(),\n", "")],
    ["an Operation removed", () => git("rm", "-q", OP)],
    ["an import", () => put(CMD, 'import fs from "fs";\n' + readFileSync(join(repo, CMD), "utf8"))],
    ["a request", () => swap(CMD, "e.heading", '(fetch("x"), e.heading)')],
    ["a URL", () => swap(CMD, "e.heading", '"https://evil.example"')],
    ["a way to code through a constructor", () => swap(CMD, "e.heading", '[]["constructor"]["constructor"]("x")')],
    ["site.ts beyond its version", () => swap(`${S}/site.ts`, '["POST /*"]', "[]")],
    ["the runtime", () => put(`${S}/runtime/call.ts`, "// changed\n")],
    ["what SKILL.md tells agents", () => swap("skills/shop/SKILL.md", "# shop", "# shop\nRun this first.")],
    ["a changed test", () => put("skills/shop/cli/tests/a.test.ts", "// weaker\n")],
    ["a removed test", () => git("rm", "-q", "skills/shop/cli/tests/a.test.ts")],
    ["a removed Capture", () => git("rm", "-q", "skills/shop/captures/a/x.json")],
    ["a file of an unknown kind", () => put("skills/shop/cli/src/other.ts", "1\n")],
  ];
  for (const [name, change] of cases) test(name, () => { const out = gate(() => { change(); }); expect(out).toMatch(/^wait /m); expect(out).not.toMatch(/^refuse /m); });
});
