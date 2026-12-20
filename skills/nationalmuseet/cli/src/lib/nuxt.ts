// Nuxt's page data (`script#__NUXT_DATA__`) is one flat list: an object's and a list's values are the places of
// their own values in it, and a negative number stands for what JSON has no word for (undefined).

/** The first object in the data that has all of `keys`, with its values in place; null when there is none. */
export function findObject(data: readonly unknown[], keys: readonly string[]): unknown {
  const at = data.findIndex((x) => x !== null && typeof x === "object" && !Array.isArray(x) && keys.every((k) => k in x));
  return at < 0 ? null : valueAt(data, at, new Set());
}

function valueAt(data: readonly unknown[], at: unknown, open: Set<number>): unknown {
  if (typeof at !== "number" || at < 0 || at >= data.length || open.has(at)) return undefined;
  const x = data[at];
  if (x === null || typeof x !== "object") return x;
  const inside = new Set(open).add(at);
  return Array.isArray(x) ? x.map((i) => valueAt(data, i, inside)) : Object.fromEntries(Object.entries(x).map(([k, i]) => [k, valueAt(data, i, inside)]));
}
