// KultuNaut declares every page ISO-8859-1 and sends a few event pages as UTF-8, which are then read as "KÃ¸benhavn".
const BYTE = new Map(Array.from({ length: 256 }, (_, b) => [new TextDecoder("windows-1252").decode(new Uint8Array([b])), b] as const));

const CONTINUED = [...BYTE].filter(([, b]) => b >= 0x80 && b <= 0xbf).map(([c]) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`).join("");
/** A UTF-8 character read as two to four others. */
const SEQUENCE = new RegExp(`[\\u00c2-\\u00df][${CONTINUED}]|[\\u00e0-\\u00ef][${CONTINUED}]{2}|[\\u00f0-\\u00f4][${CONTINUED}]{3}`, "g");
/** "à" and the hard space end in a hard space, which the page's reading has made a space, or cut. */
const SPACED = /[\u00c2\u00c3](?: |$)/g;

/** The text as it was meant: every such character read again, when no other character shows that the text was right. */
export function repaired(text: string): string {
  if (text.search(SEQUENCE) < 0 || /[\u00a1-\u00ff]/.test(text.replace(SEQUENCE, "").replace(SPACED, ""))) return text;
  return text
    .replace(SEQUENCE, (s) => new TextDecoder().decode(new Uint8Array([...s].map((c) => BYTE.get(c)!))))
    .replace(SPACED, (s) => (s[0] === "\u00c3" ? "à " : " ").slice(0, s.length));
}

/** Every string in a picked object. */
export const allRepaired = <T>(value: T): T =>
  (typeof value === "string" ? repaired(value) : Array.isArray(value) ? value.map(allRepaired) : value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, allRepaired(v)])) : value) as T;
