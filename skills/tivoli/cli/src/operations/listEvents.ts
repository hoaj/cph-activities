// From captures/event-list/GET-api-content-umbraco-delivery-api-v2-content.shape.json: the Umbraco content API the
// page /program/events asks for its list, with the same filters: the events tagged "Program - Events", with a showing
// from the given day on. Each event comes with every showing (crmData[].timeslots), start and end in UTC.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { dayBefore, toRows } from "../lib/events";

/** The tag "Program - Events (Inkluderet i entréen)" the events page filters on. */
const EVENTS_TAG = "5bd793e9-7e4f-4db1-85d1-f588b726392c";
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const text = z.string().nullish();
const slot = z.object({ content: z.object({ id: text, properties: z.object({ startTime: text /* 2026-12-25T19:45:00.0000000Z */, endTime: text }) }) });
const entity = z.object({
  id: z.string().min(1),
  name: z.string(),
  route: z.object({ path: z.string() /* /program/events/julefyrvaerkeri */ }),
  properties: z.object({
    entityName: text,
    shortDescription: text,
    meta_description: text,
    priceLow: z.number().nullish(),
    priceHigh: z.number().nullish(),
    priceExtraInfo: z.array(z.object({ properties: z.object({ label: text }) })).nullish(),
    ticketLink: z.object({ url: text }).nullish(),
    place: z.array(z.object({ name: text })).nullish(),
    crmData: z.array(z.object({ properties: z.object({ timeslots: z.object({ items: z.array(slot) }).nullish() }) })).nullish(),
  }),
});

export default defineOperation({
  name: "GET /api/content/umbraco/delivery/api/v2/content",
  effect: "read",
  rest: {
    method: "GET",
    path: "/api/content/umbraco/delivery/api/v2/content",
    query: (v) => ({
      expand: "properties[$all]",
      filter: ["contentType:eventEntity", `tags:${EVENTS_TAG}`, `showtimeStart:${dayBefore(v.from ?? today())}T00:00:00.000Z|`],
      sort: "firstShowtimeStart:asc",
      take: "1000",
      lang: "da-DK",
    }),
  },
  // the first day asked for (YYYY-MM-DD, Copenhagen); without it, today
  variables: z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
  response: z.object({ total: z.number(), items: z.array(entity) }).superRefine((page, ctx) => {
    // An empty programme is an empty list; events none of which can be read are a changed API.
    if (page.items.length > 0 && !page.items.some((e) => toRows(e) !== null)) {
      ctx.addIssue({ code: "custom", path: ["items"], message: "no event in the programme has a title and showings that can be read" });
    }
  }),
});
