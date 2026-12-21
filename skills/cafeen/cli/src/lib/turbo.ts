// cafeen.org is a React Router (Remix) app: a route's data comes as a turbo-stream, one JSON array in which every value
// is stored once and objects and lists point at other entries by index. This turns that array back into the value.

// The stream's constants for values that are no entry (turbo-stream's HOLE, NaN, -Infinity, -0, null, Infinity, undefined).
const CONSTANTS: Record<number, unknown> = { [-1]: undefined, [-2]: Number.NaN, [-3]: -Infinity, [-4]: -0, [-5]: null, [-6]: Infinity, [-7]: undefined };

/** The value at the root of a turbo-stream's first line; throws on a pointer out of range or a type it does not know. */
export function decodeTurbo(flat: readonly unknown[]): unknown {
  const done = new Map<number, unknown>();
  const at = (i: unknown): unknown => {
    if (typeof i !== "number" || !Number.isInteger(i)) throw new Error(`a pointer that is no index: ${String(i)}`);
    if (i < 0) {
      if (!(i in CONSTANTS)) throw new Error(`an unknown constant ${i}`);
      return CONSTANTS[i];
    }
    if (i >= flat.length) throw new Error(`a pointer past the end: ${i}`);
    if (done.has(i)) return done.get(i);
    const v = flat[i];
    if (Array.isArray(v)) {
      // A list whose first item is a string is a typed value: ["D", ms] is a date. A plain list holds only pointers.
      if (typeof v[0] === "string") {
        if (v[0] === "D" && typeof v[1] === "number") {
          const d = new Date(v[1]).toISOString();
          done.set(i, d);
          return d;
        }
        throw new Error(`a typed value it does not read: ${v[0]}`);
      }
      const list: unknown[] = [];
      done.set(i, list);
      for (const p of v) list.push(at(p));
      return list;
    }
    if (v !== null && typeof v === "object") {
      const obj: Record<string, unknown> = {};
      done.set(i, obj);
      for (const [k, p] of Object.entries(v)) {
        const key = /^_(\d+)$/.exec(k) ? flat[Number(k.slice(1))] : undefined;
        if (typeof key !== "string") throw new Error(`a key that points at no name: ${k}`);
        obj[key] = at(p);
      }
      return obj;
    }
    return v;
  };
  return at(0);
}
