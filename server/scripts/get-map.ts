// Fetches the map data (tiles, fonts, sprites) that each city's map.json pins into server/map/<city>/. The Dockerfile runs it, and
// so does anyone who runs the server locally:
//   bun server/scripts/get-map.ts
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { cities } from "../cities";

/** Downloads the archive, checks its SHA-256, and replaces `dest` with what it holds. On a failure `dest` is as it was. */
export async function getMap(url: string, sha256: string, dest: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const got = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
  if (got !== sha256) throw new Error(`${url} has SHA-256 ${got}, not the pinned ${sha256}`);
  mkdirSync(dirname(dest), { recursive: true });
  const tmp = mkdtempSync(`${dest}-`);
  try {
    writeFileSync(join(tmp, "map.tar.gz"), bytes);
    mkdirSync(join(tmp, "map"));
    const tar = Bun.spawnSync(["tar", "-xzf", join(tmp, "map.tar.gz"), "-C", join(tmp, "map")]);
    if (tar.exitCode !== 0) throw new Error(`tar: ${tar.stderr}`);
    if (existsSync(dest)) renameSync(dest, join(tmp, "old"));
    try {
      renameSync(join(tmp, "map"), dest);
    } catch (e) {
      if (existsSync(join(tmp, "old"))) renameSync(join(tmp, "old"), dest);
      throw e;
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  await Promise.all(Object.values(cities).map(async ({ id, map: { tag, sha256 } }) => {
    await getMap(`https://github.com/hoaj/hvaskerder/releases/download/${tag}/map.tar.gz`, sha256, join(import.meta.dir, "..", "map", id));
    console.log(`server/map/${id}/ holds ${tag}`);
  }));
}
