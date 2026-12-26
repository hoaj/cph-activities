// One-off: renders public/icon.svg to icon-512.png, icon-192.png and favicon.ico (an ICO holding a 64x64 PNG),
// and each city's pictures/og.png, the 1200x630 picture of a shared link: the wordmark hva’skerder, its apostrophe the logo's pin.
// Uses the system Chrome headless (SITE_CLI_CHROME, else the macOS default), no dependency.
//   bun server/scripts/make-icons.ts
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cities, type City } from "../cities";

const pub = join(import.meta.dir, "..", "public");
const chrome = process.env.SITE_CLI_CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const svg = readFileSync(join(pub, "icon.svg"), "utf8");
const tmp = mkdtempSync(join(tmpdir(), "make-icons-"));

function shot(name: string, page: string, width: number, height: number): Uint8Array {
  const html = join(tmp, `${name}.html`);
  const png = join(tmp, `${name}.png`);
  writeFileSync(html, page);
  const p = Bun.spawnSync([
    chrome, "--headless=new", "--disable-gpu", "--no-sandbox", "--hide-scrollbars", "--default-background-color=00000000",
    `--user-data-dir=${join(tmp, `profile-${name}`)}`, `--window-size=${width},${height}`, `--screenshot=${png}`, `file://${html}`,
  ]);
  if (p.exitCode !== 0) throw new Error(`Chrome failed (${p.exitCode}): ${p.stderr.toString().slice(0, 300)}`);
  return new Uint8Array(readFileSync(png));
}

function render(size: number): Uint8Array {
  return shot(`i${size}`, `<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${svg.replace(/ width="\d+" height="\d+"/, "")}`, size, size);
}

/** The pin of icon.svg alone, tilted into an apostrophe. */
const PIN = `<svg viewBox="120 100 270 350" style="width:55px;height:71px;margin:6px 2px 0 -6px;flex:none"><g transform="rotate(28 256 280)"><path d="M256 440 L160.7 275 A110 110 0 1 1 351.3 275 Z" fill="#ff5a4e"/><circle cx="256" cy="220" r="42" fill="#16142b"/></g></svg>`;
const font = (name: string) => `file://${Bun.resolveSync(`@fontsource-variable/${name}/files/${name}-latin-wght-normal.woff2`, join(import.meta.dir, "..", "web"))}`;

function og(city: City): Uint8Array {
  const pill = (text: string, on = false) => `<span style="padding:14px 26px;border-radius:999px;background:${on ? "#ff5a4e" : "#2a2745"};color:${on ? "#16142b" : "#fff4ea"};font-weight:600">${text}</span>`;
  return shot(`og-${city.id}`, `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Inter;font-weight:100 900;src:url("${font("inter")}")}
@font-face{font-family:"Space Grotesk";font-weight:300 700;src:url("${font("space-grotesk")}")}
html,body{margin:0;width:1200px;height:630px;background:#16142b;font-family:Inter,sans-serif}
</style><body><div style="box-sizing:border-box;height:630px;padding:96px;display:flex;flex-direction:column;gap:40px">
<div style="display:flex;align-items:flex-start;font:700 136px/1 'Space Grotesk',sans-serif;letter-spacing:-0.035em;color:#fff4ea"><span>hva</span>${PIN}<span>skerder</span></div>
<p style="margin:0;max-width:900px;font-size:34px;line-height:1.4;color:#c9c4d9">Hvad sker der i byen i dag og de næste 13 dage? Koncerter, teater, udstillinger, markeder og meget mere, på ét kort.</p>
<div style="display:flex;gap:14px;font-size:24px">${pill(city.words.da.short, true)}${pill("Koncerter")}${pill("Scene")}${pill("Gratis")}${pill("For børn")}</div>
</div></body>`, 1200, 630);
}

/** An ICO container with one PNG image (size at most 255 here). */
export function ico(png: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(22 + png.length);
  const v = new DataView(out.buffer);
  v.setUint16(2, 1, true); // type: icon
  v.setUint16(4, 1, true); // one image
  out[6] = size; out[7] = size; // width, height
  v.setUint16(10, 1, true); // planes
  v.setUint16(12, 32, true); // bits per pixel
  v.setUint32(14, png.length, true);
  v.setUint32(18, 22, true); // offset of the image data
  out.set(png, 22);
  return out;
}

if (import.meta.main) {
  try {
    writeFileSync(join(pub, "icon-512.png"), render(512));
    writeFileSync(join(pub, "icon-192.png"), render(192));
    writeFileSync(join(pub, "favicon.ico"), ico(render(64), 64));
    for (const city of Object.values(cities)) writeFileSync(join(import.meta.dir, "..", "cities", city.id, "pictures", "og.png"), og(city));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
