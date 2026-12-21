// The Zod shape of one entry in Luma's lists (the Copenhagen page's and a calendar's), only what the command reads.
import { z } from "zod";
import { copenhagen } from "./events";

const money = z.object({ cents: z.number(), currency: z.string() });

export const entry = z.object({
  // "luma", or "external" for a link the calendar's host added to an event on another site (Eventbrite, Billetto, …)
  platform: z.string().nullish(),
  event: z.object({
    // an external entry has none
    api_id: z.string().nullish(),
    name: z.string(),
    start_at: z.string() /* ISO instant, UTC */,
    end_at: z.string().nullish(),
    // the event page's slug on luma.com
    url: z.string().nullish(),
    location_type: z.string().nullish() /* offline, online, … */,
    visibility: z.string().nullish() /* public, members-only, … */,
    geo_address_info: z.object({ address: z.string().nullish(), full_address: z.string().nullish(), country_code: z.string().nullish() }).nullish(),
    coordinate: z.object({ latitude: z.number(), longitude: z.number() }).nullish(),
  }),
  ticket_info: z
    .object({
      is_free: z.boolean().nullish(),
      is_sold_out: z.boolean().nullish(),
      price: money.extend({ is_flexible: z.boolean().nullish() }).nullish(),
      max_price: money.nullish(),
    })
    .nullish(),
});

/** A page of a list: an empty one is an empty list; entries none of which can be read are a changed answer. */
export const page = z
  .object({ entries: z.array(entry), has_more: z.boolean(), next_cursor: z.string().nullish() })
  .superRefine((p, ctx) => {
    if (p.entries.length > 0 && !p.entries.some((e) => (e.event.api_id || e.platform === "external") && copenhagen(e.event.start_at) !== null && e.event.name.trim() !== "")) {
      ctx.addIssue({ code: "custom", path: ["entries"], message: "no event on the page has an id, a start and a title" });
    }
  });
