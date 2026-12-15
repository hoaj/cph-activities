// fixer/verify check: the verdict on a drift fixer's pull request from `check --writes` on main and on the change, with
// stand-ins for bun, xvfb-run and timeout that answer from files.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const VERIFY = join(import.meta.dir, "../fixer/verify");
const TITLE = "cph-activities:shop:listThings:zod:x:invalid_type";
let dir: string;

const tool = (name: string, text: string) => {
  writeFileSync(join(dir, "bin", name), `#!/bin/bash\n${text}`);
  chmodSync(join(dir, "bin", name), 0o755);
};
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fixer-verify-"));
  mkdirSync(join(dir, "bin"));
  // Run in a skill's cli folder: install, tsc and check answer from its files install-exit, envelope.json and exit-code.
  tool("bun", `case "$1" in
  install) exit "$(cat install-exit)";;
  node_modules/*) exit 0;;
  src/main.ts) cat envelope.json; exit "$(cat exit-code)";;
esac
exit 9
`);
  tool("xvfb-run", `[ "$1" != -a ] || shift; exec "$@"\n`);
  tool("timeout", `shift 3; exec "$@"\n`);
  mkdirSync(join(dir, "main/skills/shop/cli/src/operations"), { recursive: true });
  writeFileSync(join(dir, "main/skills/shop/cli/src/operations/a.ts"), "");
  mkdirSync(join(dir, "pr/skills/shop/cli"), { recursive: true });
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// One side's install exit, check's exit and envelope.
const side = (which: "main" | "pr", install: number, exit = 0, envelope: unknown = {}) => {
  const cli = join(dir, which, "skills/shop/cli");
  writeFileSync(join(cli, "install-exit"), `${install}\n`);
  writeFileSync(join(cli, "exit-code"), `${exit}\n`);
  writeFileSync(join(cli, "envelope.json"), JSON.stringify(envelope));
};
const drifted = (title = TITLE, operation = "listThings") => side("main", 0, 3, { ok: false, error: { kind: "drift", drifts: [{ fingerprint: title, operation }] } });
const verdict = (title = TITLE) => {
  const out = join(dir, "output");
  writeFileSync(out, "");
  Bun.spawnSync([VERIFY, "check", join(dir, "main"), join(dir, "pr")], {
    env: { PATH: `${join(dir, "bin")}:${process.env.PATH}`, SKILL: "shop", KIND: "drift", TITLE: title, GITHUB_OUTPUT: out },
  });
  return /^verdict=(.*)$/m.exec(readFileSync(out, "utf8"))?.[1];
};

describe("verify check", () => {
  test("main that cannot be installed is an outage", () => {
    side("main", 75); side("pr", 0);
    expect(verdict()).toBe("retry");
  });
  test("a change that cannot be installed after main was is an outage too: the gate keeps its dependencies main's", () => {
    drifted(); side("pr", 75);
    expect(verdict()).toBe("retry");
  });
  test("a site that does not answer the change, after it answered main, is the change's", () => {
    drifted(); side("pr", 0, 5);
    expect(verdict()).toBe("gave-up");
  });
  test("a change whose Operation runs and passes", () => {
    drifted(); side("pr", 0, 0, { ok: true, operations: [{ operation: "listThings", status: "ok" }] });
    expect(verdict()).toBe("ok");
  });
  test("the fix of an HTTP Drift may rename its Operation", () => {
    const title = "cph-activities:shop:GET /api/a:http::404";
    drifted(title, "GET /api/a"); side("pr", 0, 0, { ok: true, operations: [{ operation: "GET /api/b", status: "ok" }] });
    expect(verdict(title)).toBe("ok");
  });
});
