// What a pull request of the weekly judge (server/judge) may change: the analysis's PROMPT and PROMPT_VERSION, raised by one,
// and nothing else, not even the answer's shape. CI's judge-ci.yml runs main's copy of it on each claude/judge-* branch.
//   bun scripts/judge-gate.ts <base-ref> [<head-ref>, default HEAD]     prints what is wrong, and exits 1 when anything is
const FILE = "server/src/analyse/index.ts";
const PROMPT = /export const PROMPT = `([^`]*)`;/;
const VERSION = /export const PROMPT_VERSION = (\d+);/;
/** The line that gives the answer's fields: parseAnalysis reads that shape. */
const shapeOf = (prompt: string) => prompt.split("\n").find((l) => l.startsWith("{"));

export function problems(changed: string[], before: string, after: string): string[] {
  const out: string[] = [];
  const others = changed.filter((f) => f !== FILE);
  if (others.length) out.push(`only ${FILE} may change, not ${others.join(", ")}`);
  if (!changed.includes(FILE)) return [...out, `${FILE} is unchanged`];
  const [p0, p1, v0, v1] = [PROMPT.exec(before), PROMPT.exec(after), VERSION.exec(before), VERSION.exec(after)];
  if (!p0 || !v0) return [...out, `main's ${FILE} has no PROMPT or PROMPT_VERSION the gate knows`];
  if (!p1 || !v1) return [...out, `PROMPT or PROMPT_VERSION is gone, or not a plain template`];
  const rest = (t: string) => t.replace(PROMPT, "PROMPT").replace(VERSION, "VERSION");
  if (rest(before) !== rest(after)) out.push(`something besides PROMPT and PROMPT_VERSION changed in ${FILE}`);
  if (Number(v1[1]) !== Number(v0[1]) + 1) out.push(`PROMPT_VERSION must go from ${v0[1]} to ${Number(v0[1]) + 1}, not ${v1[1]}`);
  if (p1[1] === p0[1]) out.push("PROMPT is unchanged");
  if (p1[1]!.includes("${")) out.push("PROMPT may not interpolate");
  // a backslash before the closing backtick would escape it, and the template would run on into the code
  if (p1[1]!.endsWith("\\")) out.push("PROMPT may not end with a backslash");
  if (shapeOf(p1[1]!) !== shapeOf(p0[1]!)) out.push("the answer's shape (the prompt's line of fields) changed");
  return out;
}

if (import.meta.main) {
  const [base, head = "HEAD"] = process.argv.slice(2);
  if (!base) throw new Error("usage: bun scripts/judge-gate.ts <base-ref> [<head-ref>]");
  const git = (...a: string[]) => {
    const p = Bun.spawnSync(["git", ...a]);
    if (!p.success) throw new Error(`git ${a.join(" ")}: ${p.stderr}`);
    return p.stdout.toString();
  };
  const changed = git("diff", "--name-only", `${base}...${head}`).split("\n").filter(Boolean);
  const found = problems(changed, git("show", `${base}:${FILE}`), changed.includes(FILE) ? git("show", `${head}:${FILE}`) : "");
  for (const p of found) console.log(p);
  process.exit(found.length ? 1 : 0);
}
