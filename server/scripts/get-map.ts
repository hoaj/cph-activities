// Fetches the map data (tiles, fonts, sprites) that data/map.json pins into server/map/. The Dockerfile runs it, and
// so does anyone who runs the server locally:
//   bun server/scripts/get-map.ts
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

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
  const server = join(import.meta.dir, "..");
  const { tag, sha256 } = await Bun.file(join(server, "data", "map.json")).json();
  await getMap(`https://github.com/hoaj/cph-activities/releases/download/${tag}/map.tar.gz`, sha256, join(server, "map"));
  console.log(`server/map/ holds ${tag}`);
}
