import { afterAll, beforeEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pin from "../cities/kbh/map.json";
import { getMap } from "../scripts/get-map";

const root = mkdtempSync(join(tmpdir(), "get-map-test-"));
mkdirSync(join(root, "src", "fonts"), { recursive: true });
writeFileSync(join(root, "src", "copenhagen.pmtiles"), "tiles");
writeFileSync(join(root, "src", "fonts", "a.pbf"), "font");
Bun.spawnSync(["tar", "-czf", join(root, "map.tar.gz"), "-C", join(root, "src"), "."]);
const bytes = readFileSync(join(root, "map.tar.gz"));
const sha = (b: Uint8Array) => new Bun.CryptoHasher("sha256").update(b).digest("hex");
const server = Bun.serve({
  port: 0,
  fetch: (req) => (new URL(req.url).pathname === "/map.tar.gz" ? new Response(bytes) : new URL(req.url).pathname === "/broken" ? new Response("not a tar") : new Response(null, { status: 404 })),
});
afterAll(() => {
  server.stop(true);
  rmSync(root, { recursive: true, force: true });
});
const url = (path: string) => `http://localhost:${server.port}/${path}`;
const dest = join(root, "out", "map");
beforeEach(() => rmSync(join(root, "out"), { recursive: true, force: true }));

test("fetches the archive and replaces what was there", async () => {
  mkdirSync(dest, { recursive: true });
  writeFileSync(join(dest, "old"), "old");
  await getMap(url("map.tar.gz"), sha(bytes), dest);
  expect(readdirSync(dest).sort()).toEqual(["copenhagen.pmtiles", "fonts"]);
  expect(readFileSync(join(dest, "fonts", "a.pbf"), "utf8")).toBe("font");
  expect(readdirSync(join(root, "out"))).toEqual(["map"]);
});

test("a wrong SHA-256, a missing file and a broken archive fail and leave what was there", async () => {
  mkdirSync(dest, { recursive: true });
  writeFileSync(join(dest, "old"), "old");
  await expect(getMap(url("map.tar.gz"), "0".repeat(64), dest)).rejects.toThrow("not the pinned");
  await expect(getMap(url("nothing"), sha(bytes), dest)).rejects.toThrow("404");
  await expect(getMap(url("broken"), sha(new TextEncoder().encode("not a tar")), dest)).rejects.toThrow("tar");
  expect(readdirSync(dest)).toEqual(["old"]);
  expect(readdirSync(join(root, "out"))).toEqual(["map"]);
});

test("the pin names a map-data release and a SHA-256", () => {
  expect(pin.tag).toMatch(/^map-data-\d{4}-\d\d-\d\d(-\d+)?$/);
  expect(pin.sha256).toMatch(/^[0-9a-f]{64}$/);
});
