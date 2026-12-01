// The skills carry identical copies of the runtime, so CI runs its browser tests for kultunaut only (ci.yml). What they
// depend on must therefore be the same in every skill: these files, and the locked version of each dependency.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const skills = join(import.meta.dir, "../skills");
// one pattern with all of them in braces would match nothing
const FILES = ["src/main.ts", "src/runtime/**", "tests/{helpers,browser.test,transport.test}.ts"].map((p) => new Bun.Glob(p));

function copy(skill: string) {
  const cli = join(skills, skill, "cli");
  const read = (file: string) => readFileSync(join(cli, file), "utf8");
  const { packages } = Bun.JSONC.parse(read("bun.lock")) as { packages: Record<string, string[]> };
  return Object.fromEntries([
    ...FILES.flatMap((g) => [...g.scanSync(cli)]).map((file) => [file, Bun.hash(read(file))]),
    ...Object.keys(JSON.parse(read("package.json")).dependencies).map((name) => [name, packages[name]?.[0]]),
  ]);
}

/** The tests that start Chrome: the only ones CI's Test step leaves out. */
const browserTests = (skill: string) =>
  [...new Bun.Glob("**/*.test.ts").scanSync(join(skills, skill, "cli/tests"))].filter((f) => readFileSync(join(skills, skill, "cli/tests", f), "utf8").includes("SITE_CLI_SKIP_BROWSER")).sort();

const all = [...new Bun.Glob("*/cli/package.json").scanSync(skills)].map((p) => p.split("/")[0]!).sort();
test("there are skills to compare", () => expect(all.length).toBeGreaterThan(1));
for (const skill of all) {
  test(`${skill} has kultunaut's runtime, browser tests and dependencies`, () => expect(copy(skill)).toEqual(copy("kultunaut")));
  test(`${skill} has no other browser test than those CI runs`, () => expect(browserTests(skill)).toEqual(["browser.test.ts", "transport.test.ts"]));
}
