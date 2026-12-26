/**
 * Every source, one file each: its name, its command and how its rows become items. Which of them a city reads, where it
 * asks them and who leads is the city's own list (server/cities).
 */
import ALL from "../../../cities/kbh/sources";
import type { Item, Source } from "../types";
import { toItems, type Raw, type SourceDef } from "./source";

export type SourceName = keyof typeof ALL;
export const SOURCE_DEFS: Record<SourceName, SourceDef> = ALL;
/** Every source, who leads first. */
export const SOURCES = Object.keys(ALL) as SourceName[];

/** A command's answer to the asked date's items. */
export const itemsOf = (source: Source, raw: Raw, date: string, ...more: unknown[]): Item[] => toItems(source, SOURCE_DEFS[source], raw, date, ...more);
