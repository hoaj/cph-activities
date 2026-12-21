// Reads DAC's calendar out of the page's scripts. The page is a Next.js one: its data is no JSON document but text in
// parts, `self.__next_f.push([1,"<part>"])`, one part per script, which together hold one row per line. The calendar's
// row is `42:["$","$L44",null,{"events":[…],"nextStartDate":…}]`, with every day it covers, those with no event too.
import { z } from "zod";

const parent = z.object({
  id: z.number(),
  title: z.string(),
  eventTypeTitle: z.string().nullable().optional(),
  veevart: z.object({ ticketLink: z.string().nullable().optional() }).nullable().optional(),
});
const occurrence = z.object({ startAt: z.string(), endAt: z.string().nullable().optional(), freeCapacity: z.number().nullable().optional() });
const item = z.object({
  // the event; the second time the page names it, a reference to the first: "$42:props:events:0:items:0:parent"
  parent: z.union([z.string(), parent]),
  url: z.string() /* /begivenheder/<slug>?date=2027-01-14 */,
  freeCapacity: z.number().nullable().optional(),
  occurrences: z.array(occurrence),
});
export const calendar = z.object({
  events: z.array(z.object({ date: z.string(), items: z.array(item) })),
  // the first day the page does not have; a page asked for one day (?date=) has none
  nextStartDate: z.string().nullable().optional(),
});

export type Parent = z.infer<typeof parent>;
export type Item = z.infer<typeof item>;
export type Calendar = z.infer<typeof calendar>;

const PUSH = /^self\.__next_f\.push\((\[.*\])\)$/s;
const ROW = /[0-9a-f]+:\["\$","\$L[0-9a-f]+",null,\{"events":\[/;

/** The calendar's row as the page has it, or null when no script holds it. */
export function calendarIn(scripts: readonly string[]): unknown {
  try {
    const text = scripts
      .map((s) => PUSH.exec(s)?.[1])
      .map((part) => (part ? JSON.parse(part)[1] : ""))
      .filter((part) => typeof part === "string")
      .join("");
    const at = ROW.exec(text);
    if (!at) return null;
    const end = text.indexOf("\n", at.index);
    const row = text.slice(at.index, end < 0 ? undefined : end);
    return JSON.parse(row.slice(row.indexOf(":") + 1))[3];
  } catch {
    return null;
  }
}

/** The event an item is a day of, also when the page only refers to where it wrote it first; null when it is not there. */
export function parentOf(page: Calendar, it: Item): Parent | null {
  if (typeof it.parent !== "string") return it.parent;
  let at: any = page;
  for (const key of it.parent.split(":props:")[1]?.split(":") ?? []) at = at?.[key];
  const found = parent.safeParse(at);
  return found.success ? found.data : null;
}
