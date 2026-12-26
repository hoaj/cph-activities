// bun run test
// All tests but those that start Chrome (scripts/browser-tests.ts). Every CLI skill has a copy of the runtime and of its
// tests, and they were 93 % of a run: a copy runs once for each version of the runtime (with its tests' helpers and the
// locked dependencies), in the first skill that has it. A test that imports the skill's own code runs in every skill.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** An import of what is the skill's own: under src/, all but the runtime and main.ts, which is given its site by the tests. */
const OWN = /["']\.\.\/src\/(?!runtime\/|main["'])/;

/** The locked version of each dependency the skill names itself. */
function locked(cli: string): string[] {
  const lock = Bun.JSONC.parse(readFileSync(join(cli, "bun.lock"), "utf8")) as any;
  return Object.keys(lock.workspaces?.[""]?.dependencies ?? {}).map((name) => String(lock.packages?.[name]?.[0]));
}

/** The skills' test files to run, from the root, and how many there are. */
export function skillTests(root: string): { run: string[]; of: number } {
  const seen = new Set<string>();
  const run: string[] = [];
  let of = 0;
  for (const manifest of [...new Bun.Glob("skills/*/cli/package.json").scanSync(root)].sort()) {
    const cli = manifest.slice(0, -"/package.json".length);
    const read = (file: string) => readFileSync(join(root, cli, file), "utf8");
    const files = ["src/main.ts", "tsconfig.json", "src/runtime/**/*", "tests/**/*"].flatMap((g) => [...new Bun.Glob(g).scanSync(join(root, cli))]).sort();
    const isTest = (file: string) => file.endsWith(".test.ts");
    const runtime = JSON.stringify([existsSync(join(root, cli, "bun.lock")) ? locked(join(root, cli)) : cli, files.filter((f) => !isTest(f)).map((f) => [f, read(f)])]);
    for (const file of files.filter(isTest)) {
      of++;
      const text = read(file);
      const version = Bun.hash(JSON.stringify([OWN.test(text) ? cli : runtime, file, text])).toString();
      if (!seen.has(version)) run.push(`${cli}/${file}`);
      seen.add(version);
    }
  }
  return { run, of };
}

if (import.meta.main) {
  const root = join(import.meta.dir, "..");
  const { run, of } = skillTests(root);
  console.log(`test: ${run.length} of the skills' ${of} test files, the rest are copies; and all of server/ and tests/`);
  const p = Bun.spawnSync([process.execPath, "test", "--parallel=3", ...["server", "tests", ...run].map((f) => `./${f}`)], { cwd: root, env: { ...process.env, SITE_CLI_SKIP_BROWSER: "1" }, stdio: ["ignore", "inherit", "inherit"] });
  process.exit(p.exitCode ?? 1);
}
