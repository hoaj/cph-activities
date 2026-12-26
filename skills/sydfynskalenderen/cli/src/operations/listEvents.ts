// From captures/event-list/GET-root.shape.json: the front page, whose data is in one attribute as JSON: the events of the next
// ten days or so (`daily`), and exhibitions (`recurring`), which are not read. The site's search is behind a reCAPTCHA, and its
// API answers 401: neither is asked.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const text = z.string().nullable();
const event = z.object({
  id: z.number(),
  slug: z.string().min(1),
  name: z.string().min(1),
  description: text,
  place: z.object({ name: text, address: text, zipCode: text, city: text }).nullable(),
  category: z.object({ name: z.string() }).nullable(),
  link: text /* the organiser's page */,
  startDate: z.iso.datetime() /* in UTC */,
  endDate: z.iso.datetime().nullable(),
  time: text /* a note on the hours */,
  priceType: z.number() /* 1 not stated, 2 free, 3 a price */,
  ticketPrice: text,
  ticketSale: text,
});
export type SiteEvent = z.infer<typeof event>;
const page = z.object({ props: z.object({ events: z.object({ daily: z.array(event) }) }) });

export default defineOperation({
  name: "GET /",
  effect: "read",
  rest: { method: "GET", path: "/" },
  html: { fields: { page: { css: "#app", attr: "data-page" } } },
  variables: z.object({}),
  response: z.object({
    page: z
      .string()
      .transform((json, ctx): unknown => {
        try {
          return JSON.parse(json);
        } catch {
          ctx.addIssue({ code: "custom", message: "data-page is no JSON" });
          return z.NEVER;
        }
      })
      .pipe(page),
  }),
});
