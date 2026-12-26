import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { skillTests } from "../scripts/test";

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

const lock = (skill: string, zod = "4.0.0") => `{ "workspaces": { "": { "name": "${skill}", "dependencies": { "zod": "^4.0.0", }, }, }, "packages": { "zod": ["zod@${zod}", "", {}, "x"], } }`;
/** The test files that run of the skills a, b and c, which have one runtime, after `change`. */
function run(change: Record<string, string> = {}): string[] {
  const root = mkdtempSync(join(tmpdir(), "test-"));
  roots.push(root);
  const files: Record<string, string> = { "skills/shop-feedback/SKILL.md": "x" };
  for (const s of ["a", "b", "c"]) {
    Object.assign(files, {
      [`skills/${s}/cli/package.json`]: `{ "name": "${s}" }`,
      [`skills/${s}/cli/bun.lock`]: lock(s),
      [`skills/${s}/cli/src/main.ts`]: "main",
      [`skills/${s}/cli/src/site.ts`]: `site ${s}`,
      [`skills/${s}/cli/src/runtime/call.ts`]: "call",
      [`skills/${s}/cli/tests/helpers.ts`]: "helpers",
      [`skills/${s}/cli/tests/call.test.ts`]: 'import { run } from "../src/main"; import { call } from "../src/runtime/call";',
      [`skills/${s}/cli/tests/never-sent.test.ts`]: 'import site from "../src/site";',
      [`skills/${s}/cli/tests/list.test.ts`]: `list ${s}`,
    });
  }
  for (const [file, text] of Object.entries({ ...files, ...change })) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  const { run, of } = skillTests(root);
  expect(of).toBe(9);
  return run.map((f) => f.replace(/^skills\/(.)\/cli\/tests\/(.+)\.test\.ts$/, "$1 $2"));
}
const EACH = ["a list", "a never-sent", "b list", "b never-sent", "c list", "c never-sent"];
const copies = (change?: Record<string, string>) => run(change).filter((f) => !EACH.includes(f));

test("a copy of a runtime test runs once; a skill's own tests, and a copy that imports its own code, in every skill", () => {
  expect(run()).toEqual(["a call", ...EACH]);
});

test("it runs again in a skill whose runtime, main.ts, helpers, dependencies or copy of the test is another", () => {
  for (const [file, text] of [["src/runtime/call.ts", "other"], ["src/runtime/new.ts", "x"], ["src/main.ts", "other"], ["tests/helpers.ts", "other"], ["tests/fixtures/cli.ts", "x"], ["bun.lock", lock("b", "4.1.0")], ["tests/call.test.ts", "other"]] as const) {
    expect(copies({ [`skills/b/cli/${file}`]: text })).toEqual(["a call", "b call"]);
  }
});

test("not for what is the skill's own", () => {
  expect(copies({ "skills/b/cli/src/site.ts": "other", "skills/b/cli/src/lib/events.ts": "x", "skills/b/cli/package.json": "{}" })).toEqual(["a call"]);
});
