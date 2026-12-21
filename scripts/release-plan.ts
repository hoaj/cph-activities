// bun scripts/release-plan.ts [--root <dir>] [--tag-prefix v]
// What the daily release has to do with the commit checked out. Prints "<action> <level>":
//   none -        nothing a release holds changed since the version's tag
//   release -     the version has no tag: an earlier run bumped it and did not get to publish it
//   bump minor    a skill was added since the tag
//   bump patch    anything else a release holds changed
// Needs the tags and the history: check out with fetch-depth: 0.
import { join } from "node:path";
import { flag, git, type Git } from "./run";
import { needsBump, sourceVersion } from "./versions";

export type Plan = { action: "none" | "release" } | { action: "bump"; level: "minor" | "patch" };

export function releasePlan(root: string, tagPrefix = "v", run: Git = git): Plan {
  const tag = `refs/tags/${tagPrefix}${sourceVersion(root)}`;
  if (run(["rev-parse", "--verify", "--quiet", tag], root).code !== 0) return { action: "release" };
  // --no-renames: a file moved out of skills/ must show its old path too.
  const diff = (...args: string[]) => {
    const p = run(["diff", "--name-only", "--no-renames", "-z", ...args, tag, "HEAD"], root);
    if (p.code !== 0) throw new Error(p.stderr);
    return p.stdout.split("\0").filter(Boolean);
  };
  const dir = run(["rev-parse", "--show-prefix"], root).stdout.trim().replace(/\/$/, "");
  const changed = diff();
  if (changed.length === 0 || !needsBump(changed, dir)) return { action: "none" };
  const site = new Bun.Glob(`${dir ? `${dir}/` : ""}skills/*/cli/src/site.ts`);
  return { action: "bump", level: diff("--diff-filter=A").some((f) => site.match(f)) ? "minor" : "patch" };
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  try {
    const plan = releasePlan(flag(argv, "--root") ?? join(import.meta.dir, ".."), flag(argv, "--tag-prefix"));
    console.log(`${plan.action} ${plan.action === "bump" ? plan.level : "-"}`);
  } catch (err) {
    console.error(`release-plan: ${(err as Error).message}`);
    process.exit(1);
  }
}
