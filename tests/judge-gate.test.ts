// scripts/judge-gate.ts decides what the weekly judge's pull request may change.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { problems } from "../scripts/judge-gate";

const FILE = "server/src/analyse/index.ts";
const main = readFileSync(join(import.meta.dir, "..", FILE), "utf8");
const version = Number(/export const PROMPT_VERSION = (\d+);/.exec(main)![1]);
const raised = (t: string) => t.replace(`PROMPT_VERSION = ${version};`, `PROMPT_VERSION = ${version + 1};`);
const rule = (t: string) => t.replace("reason: when belongs is false", "A planted rule.\nreason: when belongs is false");

test("a new rule in the prompt, with the version raised by one, passes", () => {
  expect(problems([FILE], main, raised(rule(main)))).toEqual([]);
});

test("another file, or code beside the prompt, does not", () => {
  expect(problems([FILE, "server/src/app.ts"], main, raised(rule(main)))).toEqual([`only ${FILE} may change, not server/src/app.ts`]);
  expect(problems([FILE], main, raised(rule(main)).replace("const TEXT_MAX = 1500;", "const TEXT_MAX = 9000;"))).toEqual([`something besides PROMPT and PROMPT_VERSION changed in ${FILE}`]);
  expect(problems(["server/src/app.ts"], main, main)).toEqual([`only ${FILE} may change, not server/src/app.ts`, `${FILE} is unchanged`]);
});

test("the version must go up by exactly one, and the prompt must change", () => {
  expect(problems([FILE], main, rule(main))).toEqual([`PROMPT_VERSION must go from ${version} to ${version + 1}, not ${version}`]);
  expect(problems([FILE], main, raised(main))).toEqual(["PROMPT is unchanged"]);
});

test("the answer's shape stays, and the prompt stays plain text", () => {
  expect(problems([FILE], main, raised(main.replace('"startTime": string|null}', '"startTime": string|null, "x": number}')))).toEqual(["the answer's shape (the prompt's line of fields) changed"]);
  expect(problems([FILE], main, raised(rule(main).replace("A planted rule.", "A planted ${process.env.X}.")))).toEqual(["PROMPT may not interpolate"]);
  expect(problems([FILE], main, raised(main.replace("export const PROMPT = `", "export const PROMPT = String.raw`")))).toEqual(["PROMPT or PROMPT_VERSION is gone, or not a plain template"]);
  expect(problems([FILE], main, raised(main.replace('an arrival of others).`;', 'an arrival of others).\\`;')))).toEqual(["PROMPT may not end with a backslash"]);
});
