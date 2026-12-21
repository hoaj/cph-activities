// Every copy of the plugin version must be there and equal .claude-plugin/plugin.json's, or be older: a skill added in a pull
// request from before the last release, which the next one brings along. Only the daily release changes versions.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mismatches } from "../scripts/versions";

const root = join(import.meta.dir, "..");
const name = (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { name: string }).name;
// In the generator's starter/ folder there are no manifests yet; tests/bump.test.ts covers the
// logic there. The token is split so scaffolding does not replace it.
const isStarter = name.includes("__" + "PLUGIN" + "__");

test.skipIf(isStarter)("every version pin equals .claude-plugin/plugin.json, or waits for the next release", () => {
  expect(mismatches(root, true)).toEqual([]);
});
