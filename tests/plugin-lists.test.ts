// Claude Code, Cursor and Copilot install the skills their plugin.json names, and say nothing of one that is not there.
import { expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");

test("each plugin.json names every skill in skills/", () => {
  const skills = readdirSync(join(ROOT, "skills")).filter((s) => existsSync(join(ROOT, "skills", s, "SKILL.md"))).map((s) => `./skills/${s}`).sort();
  for (const file of [".claude-plugin/plugin.json", ".cursor-plugin/plugin.json", ".github/plugin/plugin.json"]) {
    expect({ file, skills: JSON.parse(readFileSync(join(ROOT, file), "utf8")).skills.sort() }).toEqual({ file, skills });
  }
});
