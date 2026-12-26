// maintainer/gate decides what the maintainer routine may merge by itself, and what it asks the maintainer about.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const GATE = join(import.meta.dir, "../maintainer/gate");
const INDEX = "server/cities/kbh/sources.ts";
const ANALYSIS = "server/src/analyse/index.ts";
let repo: string;

const git = (...a: string[]) => {
  const p = Bun.spawnSync(["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "core.hooksPath=/dev/null", "-c", "core.autocrlf=false", ...a], { cwd: repo });
  if (!p.success) throw new Error(`git ${a.join(" ")}: ${p.stderr}`);
  return p.stdout.toString().trim();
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
  repo = mkdtempSync(join(tmpdir(), "maintainer-gate-"));
  git("init", "-q", "-b", "main");
  for (const s of ["vega", "shop"]) {
    put(`skills/${s}/SKILL.md`, "---\n---\n");
    put(`skills/${s}/cli/src/commands/x.ts`, "1\n");
    put(`skills/${s}/cli/src/runtime/check.ts`, "1\n");
  }
  put(INDEX, 'import { at } from "../city";\nimport shop from "../../src/collect/sources/shop";\n\nconst ALL = {\n  // venues\n  vega,\n  shop,\n  calendar: at(calendar, "--area", "Kbh."),\n};\nexport default ALL;\n');
  put("server/cities/kbh/index.ts", "1\n");
  put("server/src/collect/sources/index.ts", "1\n");
  put("server/data/areas.geojson", "1\n");
  put("server/cities/kbh/facebook-pages.json", "[]\n");
  put("server/src/app.ts", "1\n");
  put(ANALYSIS, readFileSync(join(import.meta.dir, "..", ANALYSIS), "utf8"));
  put("server/src/events/scope.ts", "1\n");
  put("README.md", "x\n");
  git("add", "-A");
  git("commit", "-qm", "base");
});
afterAll(() => rmSync(repo, { recursive: true, force: true }));

function gate(change: () => void, onMain?: () => void): string {
  git("checkout", "-q", "-f", "-B", "base", "main");
  git("checkout", "-q", "-f", "-B", "work", "main");
  git("clean", "-ffdq");
  change();
  git("add", "-A");
  git("commit", "-q", "--allow-empty", "-m", "change");
  if (onMain) {
    // main moved on after the branch left it: what main changed is not the branch's
    git("checkout", "-q", "-f", "base");
    onMain();
    git("add", "-A");
    git("commit", "-q", "--allow-empty", "-m", "main");
  }
  const p = Bun.spawnSync(["python3", "-I", GATE, repo, "base", "work"]);
  if (!p.success) throw new Error(`${p.stderr}`);
  return p.stdout.toString().trim();
}

describe("merged by the routine", () => {
  const cases: [string, () => void][] = [
    ["a fix of the server, with a test", () => { put("server/src/app.ts", "2\n"); put("server/tests/app.test.ts", "1\n"); }],
    ["a skill's commands, and its SKILL.md", () => { put("skills/vega/cli/src/commands/x.ts", "2\n"); put("skills/vega/SKILL.md", "---\n---\nMore.\n"); }],
    ["a source added", () => { swap(INDEX, '  shop,', '  shop,\n  fresh,'); }],
    ["a new skill with its generated files, and its source", () => {
      for (const f of ["cli/src/runtime/check.ts", "cli/src/main.ts", "cli/build.ts", "install.sh", "Dockerfile", "cli/src/commands/x.ts", "SKILL.md"]) put(`skills/new/${f}`, "1\n");
      swap(INDEX, 'import shop', 'import fresh from "../../src/collect/sources/fresh";\nimport shop');
      swap(INDEX, '  shop,', '  shop,\n  fresh: at(fresh, "--area", "Kbh."),');
    }],
    ["a category's words in the analysis's prompt, and its version (#359, #364)", () => {
      swap(ANALYSIS, '  - "tegning": drawing,', '  - "tegning": a painting group, accessories, drawing,');
      put(ANALYSIS, readFileSync(join(repo, ANALYSIS), "utf8").replace(/PROMPT_VERSION = \d+/, "PROMPT_VERSION = 999"));
    }],
    ["a Facebook page added", () => put("server/cities/kbh/facebook-pages.json", '["planted"]\n')],
    ["the README", () => put("README.md", "y\n")],
    ["a file removed from a skill that stays", () => git("rm", "-q", "skills/vega/SKILL.md")],
  ];
  for (const [name, change] of cases) test(name, () => expect(gate(change)).toBe(""));
  test("what main changed since the branch left it is not the branch's", () =>
    expect(gate(() => put("server/src/app.ts", "2\n"), () => { put(".github/workflows/ci.yml", "x\n"); git("rm", "-qr", "skills/shop"); })).toBe(""));
});

describe("asks the maintainer", () => {
  const cases: [string, () => void, string][] = [
    ["a workflow", () => put(".github/workflows/ci.yml", "x\n"), "what the routine is told, checked or started by"],
    ["its own scripts", () => put("maintainer/merge", "x\n"), "what the routine is told, checked or started by"],
    ["a name that ends in a line break", () => put("maintainer/x\n", "x\n"), "what the routine is told, checked or started by"],
    ["CLAUDE.md, which the next session reads", () => put("CLAUDE.md", "x\n"), "what the routine is told, checked or started by"],
    ["an AGENTS.md anywhere", () => put("server/AGENTS.md", "x\n"), "what the routine is told, checked or started by"],
    ["Claude Code's settings", () => put(".claude/settings.json", "{}\n"), "what the routine is told, checked or started by"],
    [".mcp.json", () => put(".mcp.json", "{}\n"), "what the routine is told, checked or started by"],
    ["the root package.json, whose scripts are CI's test", () => put("package.json", "{}\n"), "what the routine is told, checked or started by"],
    ["a bunfig.toml", () => put("server/bunfig.toml", "x\n"), "what the routine is told, checked or started by"],
    ["a skill's runtime", () => put("skills/vega/cli/src/runtime/check.ts", "2\n"), "generated by site-cli-creator"],
    ["a skill's main.ts", () => put("skills/vega/cli/src/main.ts", "2\n"), "generated by site-cli-creator"],
    ["install.sh", () => put("skills/vega/install.sh", "2\n"), "generated by site-cli-creator"],
    ["scripts/", () => put("scripts/versions.ts", "2\n"), "generated by site-cli-creator"],
    ["who may go, in the analysis's prompt", () => swap(ANALYSIS, '- "aid": aid or counselling', '- "aid": counselling'), "decides which events belong on the map"],
    ["a rule on who may go, elsewhere in the prompt", () => swap(ANALYSIS, "\noutdoor: true", '\nA page listing many events is "open".\noutdoor: true'), "decides which events belong on the map"],
    ["what the answer's reason is asked to say", () => swap(ANALYSIS, "\nreason: first,", "\nreason: last,"), "decides which events belong on the map"],
    ["the code that reads who may go", () => swap(ANALYSIS, 'access === "open"', 'access !== "advert"'), "decides which events belong on the map"],
    ["an analysis whose prompt the gate cannot read", () => put(ANALYSIS, "1\n"), "decides which events belong on the map"],
    ["the rules of scope", () => put("server/src/events/scope.ts", "2\n"), "decides which events belong on the map"],
    ["a skill removed", () => git("rm", "-qr", "skills/shop"), "skills/shop: a skill removed"],
    ["a source removed from ALL", () => swap(INDEX, '  shop,\n', ""), "the source shop removed"],
    ["a source commented out of ALL", () => swap(INDEX, '  shop,\n', '  // shop,\n'), "the source shop removed"],
    ["a source filtered out after ALL", () => swap(INDEX, "export default ALL", 'export default Object.fromEntries(Object.entries(ALL).filter(([s]) => s !== "shop"))'), "more than a source's import and line changed"],
    ["a source asked for another place", () => swap(INDEX, '"Kbh."', '"Fyn"'), "where the source calendar is asked changed"],
    ["a city's boundary", () => put("server/cities/kbh/index.ts", "2\n"), "decides which events belong on the map"],
    ["how the boundary is applied", () => put("server/cities/city.ts", "2\n"), "decides which events belong on the map"],
    ["a source filtered out where the server reads the lists", () => put("server/src/collect/sources/index.ts", "2\n"), "what the server makes of the cities' sources"],
    ["two sources on a line", () => swap(INDEX, '  shop,', '  fresh, calendar: at(calendar, "--area", "Fyn"),\n  shop,'), "more than a source's import and line changed"],
    ["a source's line that is another's", () => swap(INDEX, '  shop,', '  shop: only(vega),'), "the source shop removed"],
    ["a source asked at another address", () => swap(INDEX, '"Kbh."', '"https://planted.example/"'), "where the source calendar is asked changed"],
    ["the areas a boundary is made of", () => put("server/data/areas.geojson", "2\n"), "decides which events belong on the map"],
    ["ALL unreadable", () => swap(INDEX, "const ALL", "let ALL"), "ALL can no longer be read"],
    ["a symlink", () => symlinkSync("/etc/passwd", join(repo, "server/src/x.ts")), "a link or a submodule"],
  ];
  for (const [name, change, why] of cases) test(name, () => expect(gate(change)).toContain(why));
  test("only the existing skill's generated file, not the new skill's", () =>
    expect(gate(() => { put("skills/new/cli/src/main.ts", "1\n"); put("skills/vega/cli/src/main.ts", "2\n"); })).toBe("skills/vega/cli/src/main.ts: generated by site-cli-creator"));
});
