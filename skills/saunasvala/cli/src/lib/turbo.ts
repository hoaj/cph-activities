// sauna-svala.understory.io is a React Router app: a route's data comes as a turbo-stream, one JSON array in which every
// value is stored once and objects and lists point at other entries by index. This turns that array back into the value.
// (The same decoder as cafeen's, but a typed value it does not read is undefined here: the experience page holds none
// now, and one in a field the Contract reads is still Drift at that field.)

// The stream's constants for values that are no entry (turbo-stream's HOLE, NaN, -Infinity, -0, null, Infinity, undefined).
const CONSTANTS: Record<number, unknown> = { [-1]: undefined, [-2]: Number.NaN, [-3]: -Infinity, [-4]: -0, [-5]: null, [-6]: Infinity, [-7]: undefined };

/** The value at the root of a turbo-stream's first line; throws on a pointer out of range. */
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
      // A list whose first item is a string is a typed value: ["D", ms] is a date, ["P", n] a value sent later. A plain list holds only pointers.
      if (typeof v[0] === "string") {
        const typed = v[0] === "D" && typeof v[1] === "number" ? new Date(v[1]).toISOString() : undefined;
        done.set(i, typed);
        return typed;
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

/** A route's turbo-stream answer as the runtime hands it over: the parsed array, or (when later lines follow) the text, whose first line is the array. */
export function firstLine(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  if (typeof body === "string") {
    const flat: unknown = JSON.parse(body.split("\n")[0]!);
    if (Array.isArray(flat)) return flat;
  }
  throw new Error("the answer is no turbo-stream array");
}
