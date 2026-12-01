// KultuNaut declares every page ISO-8859-1 and sends a few event pages as UTF-8, which are then read as "KÃ¸benhavn".
const BYTE = new Map(Array.from({ length: 256 }, (_, b) => [new TextDecoder("windows-1252").decode(new Uint8Array([b])), b] as const));

const CONTINUED = [...BYTE].filter(([, b]) => b >= 0x80 && b <= 0xbf).map(([c]) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`).join("");
/** A UTF-8 character read as two to four others. */
const SEQUENCE = new RegExp(`[\\u00c2-\\u00df][${CONTINUED}]|[\\u00e0-\\u00ef][${CONTINUED}]{2}|[\\u00f0-\\u00f4][${CONTINUED}]{3}`, "g");
/** "à" and the hard space end in a hard space, which the page's reading has made a space, or cut. */
const SPACED = /[\u00c2\u00c3](?: |$)/g;

/** A letter outside such a character: the text was right. */
const right = (text: string) => /[\u00c0-\u00ff]/.test(text.replace(SEQUENCE, "").replace(SPACED, ""));
const decoder = new TextDecoder("utf-8", { fatal: true });

/** The text as it was meant: every such character read again; any other text as it is. */
export function repaired(text: string): string {
  if (text.search(SEQUENCE) < 0 || right(text)) return text;
  try {
    return text
      .replace(SEQUENCE, (s) => decoder.decode(new Uint8Array([...s].map((c) => BYTE.get(c)!))))
      .replace(SPACED, (s) => (s[0] === "\u00c3" ? "à " : " ").slice(0, s.length));
  } catch {
    return text;
  }
}

const strings = (value: unknown): string[] => (typeof value === "string" ? [value] : value !== null && typeof value === "object" ? Object.values(value).flatMap(strings) : []);
const each = (value: unknown): unknown =>
  typeof value === "string" ? repaired(value) : Array.isArray(value) ? value.map(each) : value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, each(v)])) : value;

/** Every string of a page, unless one shows that the page was right: "LE CAFÉ”" alone could be either. */
export const allRepaired = <T>(page: T): T => (strings(page).some(right) ? page : (each(page) as T));
