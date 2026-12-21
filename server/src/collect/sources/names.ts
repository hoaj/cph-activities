import { SOURCE_DEFS, SOURCES, type SourceName } from ".";

/** Each source's name on the map, for the page (web/model.ts). */
export const sourceNames = (): Record<SourceName, string> => Object.fromEntries(SOURCES.map((s) => [s, SOURCE_DEFS[s].name])) as Record<SourceName, string>;
