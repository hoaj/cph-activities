// From captures/event-list/GET-experience-id.data.shape.json: the data of one gus type's page, as the storefront's
// React Router frontend asks for it when it opens the page (`?_routes=routes/experience/route`, about 15 KB): its
// text, its price and every showing it has dates for, each with its start and end in Copenhagen time, its place and
// whether it is sold out. The page's schema.org data holds only its first 20 showings, so a sold-out one late in its
// list was missing there.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { decodeTurbo, firstLine } from "../lib/turbo";
import { idOf, toRow, type Experience } from "../lib/events";

const text = z.string().nullish();
const price = z.object({ amountCents: z.number(), currency: z.string(), exponent: z.number().nullish() }).nullish();
const place = z.object({ displayName: z.array(z.string()).nullish() }).nullish();
const showing = z.object({
  eventId: z.string().min(1),
  experienceName: text,
  startTime: z.string() /* 2026-12-28T19:00:00, local */,
  endTime: text,
  timeZone: text /* Europe/Copenhagen */,
  location: place,
  status: text /* available, limited, soldOut */,
  price,
  description: text,
  checkoutHref: text,
});
const page = z.object({
  "routes/experience/route": z.object({
    data: z.object({
      experience: z.object({ id: z.string().min(1), name: z.string(), description: text }),
      events: z.array(showing),
      defaultPrice: price,
      showFromPrice: z.boolean().nullish(),
      availabilityUnavailable: z.boolean().nullish(),
    }),
  }),
});

export default defineOperation({
  name: "GET /experience/:id.data",
  effect: "read",
  rest: { method: "GET", path: "/experience/:id.data", query: () => ({ _routes: "routes/experience/route" }) },
  variables: z.object({ id: z.string().min(1) }),
  needs: { id: { from: "GET /", pick: (r) => r.links.map(idOf).find(Boolean) } },
  response: z.unknown().transform((body, ctx): Experience => {
    let value: unknown;
    try {
      value = decodeTurbo(firstLine(body));
    } catch (e) {
      ctx.addIssue({ code: "custom", path: [], message: `the page's data is no turbo-stream it can read: ${(e as Error).message}` });
      return z.NEVER;
    }
    const parsed = page.safeParse(value);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
      return z.NEVER;
    }
    const data = parsed.data["routes/experience/route"].data;
    // A page with no dates is an empty list; showings none of which can be read are a changed page.
    if (data.events.length > 0 && !data.events.some((e) => toRow(data, e) !== null)) {
      ctx.addIssue({ code: "custom", path: ["routes/experience/route", "data", "events"], message: "no showing on the page has a start and a place that can be read" });
      return z.NEVER;
    }
    return data;
  }),
});
