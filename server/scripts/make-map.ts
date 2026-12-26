// Remakes a city's map data: the Protomaps extract of its box, with the fonts and sprites its styles use, packed as
// dist/map.tar.gz, and its map.json, which pins it (hoaj/hvaskerder#68, #71). Needs go-pmtiles 1.31.2 on PATH
// (brew install pmtiles). It uploads nothing: it prints the command that does.
//   bun server/scripts/make-map.ts <city> 20261129 [tag]     (a build from https://build-metadata.protomaps.dev/builds.json)
// Give a tag (such as map-data-kbh-2026-11-29-2) to pack a build again: a published archive must not change, since older
// commits pin it.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const ASSETS = "028c18f713baecad011301ff7a69acc39bcc2ae7"; // a commit of protomaps/basemaps-assets
const FONTS = ["Noto Sans Regular", "Noto Sans Medium", "Noto Sans Italic", "Noto Sans Devanagari Regular v1"];
const FLAVORS = ["light", "grayscale", "white"];

const [id = "", build = "", named] = process.argv.slice(2);
const d = /^(\d{4})(\d\d)(\d\d)$/.exec(build);
const server = join(import.meta.dir, "..");
const pin = Bun.file(join(server, "cities", id, "map.json"));
if (!d || !(await pin.exists())) throw new Error("usage: bun server/scripts/make-map.ts <city> <YYYYMMDD> [tag], with a `box` in the city's map.json");
const tag = named ?? `map-data-${id}-${d[1]}-${d[2]}-${d[3]}`;
const { box } = await pin.json();
const tiles = `${id}.pmtiles`;

const dist = join(server, "dist");
const map = join(dist, "map");
const run = (...cmd: string[]) => {
  // COPYFILE_DISABLE: no ._ files from macOS in the archive
  const p = Bun.spawnSync(cmd, { stdout: "inherit", stderr: "inherit", env: { ...process.env, COPYFILE_DISABLE: "1" } });
  if (p.exitCode !== 0) throw new Error(`${cmd[0]} exited ${p.exitCode}`);
};
const download = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r;
};

rmSync(dist, { recursive: true, force: true });
mkdirSync(map, { recursive: true });
run("pmtiles", "extract", `https://build.protomaps.com/${build}.pmtiles`, join(map, tiles), `--bbox=${box.join()}`);
run("pmtiles", "verify", join(map, tiles));

await Bun.write(join(dist, "assets.tar.gz"), await download(`https://codeload.github.com/protomaps/basemaps-assets/tar.gz/${ASSETS}`));
run("tar", "-xzf", join(dist, "assets.tar.gz"), "-C", dist);
const assets = join(dist, `basemaps-assets-${ASSETS}`);
for (const font of [...FONTS, "OFL.txt"]) cpSync(join(assets, "fonts", font), join(map, "fonts", font), { recursive: true, dereference: true }); // most ranges are symlinks to an empty one
for (const f of FLAVORS) for (const ext of [".json", ".png", "@2x.json", "@2x.png"]) cpSync(join(assets, "sprites", "v4", f + ext), join(map, "sprites", f + ext));
await Bun.write(
  join(map, "LICENSES.txt"),
  `${tiles}: an extract of the Protomaps build ${build}, (c) OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright).
Its landcover layer: (c) ESA WorldCover project, contains modified Copernicus Sentinel data processed by the ESA WorldCover consortium, CC BY 4.0 (https://esa-worldcover.org/en/data-access).
fonts: Noto Sans, SIL Open Font License, see fonts/OFL.txt.
sprites: derived from https://github.com/tangrams/icons, under the MIT license below.

${await (await download("https://raw.githubusercontent.com/tangrams/icons/master/LICENSE.md")).text()}`,
);

const archive = join(dist, "map.tar.gz");
// No local account name in a public archive. bsdtar (macOS) and GNU tar spell it differently.
const owner = process.platform === "darwin" ? ["--uid", "0", "--gid", "0", "--uname", "root", "--gname", "root"] : ["--owner=root:0", "--group=root:0"];
run("tar", ...owner, "-czf", archive, "-C", map, ".");
const sha256 = new Bun.CryptoHasher("sha256").update(await Bun.file(archive).arrayBuffer()).digest("hex");
await Bun.write(pin, `{\n  "box": [${box.join(", ")}],\n  "tag": "${tag}",\n  "sha256": "${sha256}",\n  "tiles": "${tiles}"\n}\n`);
console.log(`${archive}: ${Bun.file(archive).size} bytes, SHA-256 ${sha256}
Upload it, then commit cities/${id}/map.json:
  gh release create ${tag} ${archive} --repo hoaj/hvaskerder --target main --latest=false --title ${tag} --notes "Map data for the website: Protomaps build ${build}, (c) OpenStreetMap contributors (ODbL). Not a release of the plugin."`);
