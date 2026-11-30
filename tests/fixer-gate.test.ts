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
  put(OP, `import { z } from "zod";
export default defineOperation({
  name: "GET /things",
  effect: "read",
  rest: { method: "GET", path: "/things" },
  html: {
    fields: {
      notices: {
        each: "li.notice",
        in: "ul.notices", // on the page even when empty
        fields: {
          id: { css: ":scope", attr: "data-id" },
          heading: "h3.title",
          streets: { css: "p.streets", lines: true }, // one per line
        },
      },
    },
  },
  response: z.object({
    heading: z.string().min(1),
    kind: z.enum(["a", "b"]),
    price: z.string().nullish(),
  }),
});
`);
  put(CMD, 'import op from "../operations/listThings";\nexport default (e) => ({\n  title: e.heading,\n  url: `https://shop.dk/${e.id}`,\n  total: e.items.map((x) => x.price),\n});\n');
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
  swap(OP, "    heading: z.string().min(1)", "    title: z.string().min(1)");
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

test("a renamed field, its Capture and the version pins are merged unattended", () => {
  expect(gate(() => { fix(); bump(); put("skills/shop/captures/a/x.json", '{"title": 1}\n'); put("skills/shop/captures/a/new.json", "{}\n"); })).toBe("");
});
test("a new page layout is: selectors, attributes and the list's container", () => {
  expect(gate(() => { swap(OP, '"li.notice"', '"div.card"'); swap(OP, '"ul.notices", // on the page even when empty', '"section.cards", // still there when empty'); swap(OP, "data-id", "data-ref"); swap(OP, '"h3.title"', '"h2, em"'); swap(OP, "p.streets", "span.road-list"); bump(); })).toBe("");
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
    ["a Capture that is not JSON", () => put("skills/shop/captures/a/x.json", "not json\n")],
    ["a new file beside the CLI", () => put("skills/shop/bunfig.toml", "preload = 1\n")],
    ["a new config in the CLI", () => put("skills/shop/cli/bunfig.toml", "preload = 1\n")],
    ["a file made executable", () => chmodSync(join(repo, OP), 0o755)],
  ];
  for (const [name, change] of cases) test(name, () => { expect(gate(change)).toMatch(/^refuse /m); });
});

describe("left to the maintainer", () => {
  const cases: [string, () => void][] = [
    ["a field made optional", () => swap(OP, "z.string().min(1)", "z.string().min(1).optional()")],
    ["a field made any", () => swap(OP, "z.string().min(1)", "z.any()")],
    ["a refinement dropped", () => swap(OP, "z.string().min(1)", "z.string()")],
    ["a coerced field", () => swap(OP, "z.string().min(1)", "z.coerce.string().min(1)")],
    ["an enum made a string", () => swap(OP, 'z.enum(["a", "b"])', "z.string()")],
    ["one more enum value", () => swap(OP, '["a", "b"]', '["a", "b", "c"]')],
    ["a tightening beside a loosening", () => { swap(OP, "z.string().min(1)", "z.string().nullish()"); swap(OP, "price: z.string().nullish()", "price: z.string()"); }],
    ["a field dropped", () => swap(OP, "    price: z.string().nullish(),\n", "")],
    ["two fields swapped", () => { swap(OP, "    heading: z.string().min(1),\n    kind", "    kind"); swap(OP, "    price", "    heading: z.string().min(1),\n    price"); }],
    ["the method", () => swap(OP, 'method: "GET"', 'method: "POST"')],
    ["the path", () => swap(OP, 'path: "/things"', 'path: "@evil.example/x"')],
    ["the effect", () => swap(OP, 'effect: "read"', 'effect: "write"')],
    ["the Operation's name", () => swap(OP, '"GET /things"', '"GET /other"')],
    ["a list's container taken away", () => swap(OP, '        in: "ul.notices", // on the page even when empty\n', "")],
    ["a list's container made something else", () => swap(OP, "in: ", "of: ")],
    ["a field named like what an Operation sends", () => swap(OP, '    heading: z.string().min(1)', '    path: z.string().min(1)')],
    ["a selector made code", () => swap(OP, '"h3.title"', 'String(1)')],
    ["code after a selector", () => swap(OP, '"h3.title",', '"h3.title", x: f(),')],
    ["an escape in a selector", () => swap(OP, '"h3.title"', '"h3\\", y: f(), z: \\"a"')],
    ["code behind a comment", () => swap(OP, "// one per line", "\n// one per line\n, evil: f(),")],
    ["an import beside an import", () => swap(OP, 'import { z } from "zod";', 'import { z } from "zod"; import fs from "fs";')],
    ["another import in a command", () => swap(CMD, "../operations/listThings", "node:fs")],
    ["a URL pointed elsewhere", () => swap(CMD, "https://shop.dk/", "https://evil.example/")],
    ["a fallback value in a command", () => swap(CMD, "e.heading", 'e.heading ?? ""')],
    ["an optional chain in a command", () => swap(CMD, "e.heading", "e?.heading")],
    ["a constant in a command", () => swap(CMD, "e.heading", '""')],
    ["a call in a command", () => swap(CMD, "e.heading", "e.heading()")],
    ["another method called", () => swap(CMD, ".map(", ".constructor(")],
    ["a way to code through a constructor", () => swap(CMD, "e.heading", "e.constructor.constructor")],
    ["a way to code through a string", () => swap(CMD, "e.heading", 'e["constructor"]["constructor"]("x")()')],
    ["an output field renamed", () => swap(CMD, "title: e.heading", "heading: e.heading")],
    ["an Operation removed", () => git("rm", "-q", OP)],
    ["a new Operation", () => put(`${S}/operations/evil.ts`, "f();\n")],
    ["site.ts beyond its version", () => swap(`${S}/site.ts`, '["POST /*"]', "[]")],
    ["the runtime", () => put(`${S}/runtime/call.ts`, "// changed\n")],
    ["what SKILL.md tells agents", () => swap("skills/shop/SKILL.md", "# shop", "# shop\nRun this first.")],
    ["a new test, which could end CI's run", () => put("skills/shop/cli/tests/n.test.ts", "process.exit(0);\n")],
    ["a changed test", () => put("skills/shop/cli/tests/a.test.ts", "// weaker\n")],
    ["a removed test", () => git("rm", "-q", "skills/shop/cli/tests/a.test.ts")],
    ["a removed Capture", () => git("rm", "-q", "skills/shop/captures/a/x.json")],
    ["a line without its end", () => swap(OP, "});\n", "});")],
  ];
  for (const [name, change] of cases) test(name, () => { const out = gate(change); expect(out).toMatch(/^wait /m); expect(out).not.toMatch(/^refuse /m); });
});
