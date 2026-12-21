// Installs the packages of every skill once for all, for the server's image: Bun loads a module once per real path, so
// a node_modules of its own cost each skill about 5 MB of the server's memory. Skills that name the same dependencies
// share one install, from the lockfile most of them have; each cli/node_modules is a link to it. Not for a checkout,
// where each skill keeps its own.
//   bun server/scripts/install-skills.ts [skills folder, default ./skills]
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(process.argv[2] ?? "skills");
const groups = new Map<string, string[]>();
for (const skill of readdirSync(root).sort()) {
  const cli = join(root, skill, "cli");
  if (!existsSync(join(cli, "package.json"))) continue;
  const deps = JSON.stringify(Object.entries(JSON.parse(readFileSync(join(cli, "package.json"), "utf8")).dependencies ?? {}).sort());
  groups.set(deps, [...(groups.get(deps) ?? []), cli]);
}
/** A lockfile without its skill's own name, by which two are the same. */
const lockOf = (cli: string): string => readFileSync(join(cli, "bun.lock"), "utf8").replace(/"name": "[^"]*"/, "");

let n = 0;
for (const clis of groups.values()) {
  const locks = clis.map(lockOf);
  const count = (lock: string) => locks.filter((l) => l === lock).length;
  const from = clis.reduce((best, cli) => (count(lockOf(cli)) > count(lockOf(best)) ? cli : best));
  const shared = join(root, ".packages", String(n++));
  mkdirSync(shared, { recursive: true });
  for (const f of ["package.json", "bun.lock"]) writeFileSync(join(shared, f), readFileSync(join(from, f)));
  const { exitCode } = Bun.spawnSync([process.execPath, "install", "--frozen-lockfile", "--production"], { cwd: shared, stdio: ["ignore", "inherit", "inherit"] });
  if (exitCode) process.exit(exitCode);
  for (const cli of clis) {
    rmSync(join(cli, "node_modules"), { recursive: true, force: true });
    symlinkSync(join(shared, "node_modules"), join(cli, "node_modules"));
  }
  console.log(`${clis.length} skills share ${shared}`);
}
