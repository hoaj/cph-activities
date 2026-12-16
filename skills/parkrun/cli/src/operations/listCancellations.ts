// From the country's "Upcoming cancellations" page (/cancellations/), read as HTML: the next three weeks' cancelled
// events, as a heading per day ("Saturday, 19 December 2026") over a list whose items each start with a link to the
// cancelled event, or the word "None!". The markup is the one parkrun's cancellations pages share (parkrun.org.uk's
// showed it; the Danish page had none on 2026-12-16).
//
// A page this cannot read for sure is Drift, never a guess: a heading that is no date, headings and lists that do not
// pair up, an item with no link, or neither headings nor "None!". Drift fails the day's fetch, so the website keeps
// what it has (a run it stored as cancelled stays cancelled), and the collector reports it.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { parseDate } from "../lib/events";

export default defineOperation({
  name: "GET /cancellations/",
  effect: "read",
  rest: { method: "GET", path: "/cancellations/" },
  html: {
    fields: {
      // The whole block's text: says "None!" when nothing is cancelled.
      text: "#mainleft",
      days: { css: "#mainleft > h2", all: true },
      lists: {
        each: "#mainleft > ul",
        in: "#content",
        fields: {
          // the first link of each item is the event; a reason may link elsewhere
          runs: { each: "li", in: ":scope", fields: { event: { css: "a", attr: "href" } } },
        },
      },
    },
  },
  variables: z.object({}),
  response: z
    .object({
      text: z.string().min(1),
      days: z.array(z.string().refine((d) => parseDate(d) !== null, "a day heading that is no date")),
      lists: z.array(z.object({ runs: z.array(z.object({ event: z.string().min(1) })).min(1) })),
    })
    .refine((p) => p.days.length === p.lists.length, { message: "day headings and lists do not pair up", path: ["lists"] })
    .refine((p) => p.days.length > 0 || /\bNone!/.test(p.text), { message: 'neither a day heading nor "None!"', path: ["days"] }),
});
