// The collector's caps per source from the environment. See server/README.md.
import { createSourceCounter, type SourceCounter } from "./counting-fetch";
import { SOURCES } from "./types";
import type { Source } from "./types";

/** Hourly upstream caps per source; a source not listed gets SOURCE_CAP_PER_HOUR (default 30). */
export const DEFAULT_CAPS: Partial<Record<Source, number>> = { kultunaut: 150, visitorservice: 60 };

const num = (env: Record<string, string | undefined>, name: string): number | undefined => {
  const v = env[name]?.trim();
  if (!v) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} must be a positive number, got "${v}"`);
  return n;
};

export function counterFromEnv(env: Record<string, string | undefined>, now?: () => number): SourceCounter {
  const caps: Partial<Record<Source, number>> = { ...DEFAULT_CAPS };
  for (const s of SOURCES) {
    const c = num(env, `SOURCE_CAP_PER_HOUR_${s.toUpperCase()}`);
    if (c) caps[s] = c;
  }
  return createSourceCounter({ defaultCap: num(env, "SOURCE_CAP_PER_HOUR") ?? 30, caps, ...(now && { now }) });
}
