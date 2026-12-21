// bun run version-check [base-ref] [--root <dir>]
// Fails when this branch changes the plugin's version: only the daily release does (.github/workflows/release.yml),
// so pull requests never compete for the next number. Compares with the commit the branch left the base at.
// Needs the base ref locally: check out with fetch-depth: 0.
import { join } from "node:path";
import { readPin, SOURCE, sourceVersion } from "./versions";
import { git, type Git } from "./run";

export type CheckResult = { ok: boolean; message: string };

export function versionCheck(root: string, base: string, run: Git = git): CheckResult {
  const head = sourceVersion(root);
  const left = run(["merge-base", base, "HEAD"], root);
  if (left.code !== 0) {
    return { ok: false, message: `no common commit with ${base}: fetch it first (actions/checkout with fetch-depth: 0)` };
  }
  // "./" reads the path relative to the plugin root, which may be a folder of the repo.
  const shown = run(["show", `${left.stdout.trim()}:./${SOURCE}`], root);
  const was = shown.code === 0 ? readPin(shown.stdout, "json") : null;
  if (was === null) return { ok: true, message: `${base} has no version yet: ${head} is the first` };
  if (head === was) return { ok: true, message: `version ${head} is unchanged` };
  return {
    ok: false,
    message:
      `this branch changes the version from ${was} to ${head}: leave it at ${was} (undo the bump). ` +
      "The daily release sets the next one (.github/workflows/release.yml)",
  };
}

export function main(argv: string[]): number {
  const rootFlag = argv.indexOf("--root");
  const root = rootFlag >= 0 ? argv[rootFlag + 1]! : join(import.meta.dir, "..");
  const base = argv.find((a, i) => !a.startsWith("--") && argv[i - 1] !== "--root") ?? "origin/main";
  try {
    const result = versionCheck(root, base);
    (result.ok ? console.log : console.error)(`version-check: ${result.message}`);
    return result.ok ? 0 : 1;
  } catch (err) {
    console.error(`version-check: ${(err as Error).message}`);
    return 1;
  }
}

if (import.meta.main) process.exit(main(process.argv.slice(2)));
