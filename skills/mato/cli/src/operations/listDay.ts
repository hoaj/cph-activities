// From captures/event-list/GET-events-copenhagen-id.shape.json (written by hand: Cloudflare refuses the Capture's
// headless Chrome, plain fetch with the honest user agent gets the page). One day of MATO's listing of a city,
// server-rendered by Next.js: its data is in the page's `self.__next_f.push` scripts, the listing at most 18 events
// with how many the day has in all. The rest load only through a server action, which the CLI never sends.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { LISTINGS, readListing, type Listing } from "../lib/events";

export default defineOperation({
  name: "GET /events/:city/:day",
  effect: "read",
  rest: { method: "GET", path: "/events/:city/:day" },
  html: { fields: { scripts: { css: "script", all: true } } },
  variables: z.object({ city: z.string().regex(/^[a-z-]+$/), day: z.string().regex(/^\d{2}-[a-z]{3}-\d{4}$/) /* 21-dec-2026 */ }),
  response: z.object({ scripts: z.array(z.string()) }).transform((page, ctx): Listing => {
    const listing = readListing(page.scripts);
    if (typeof listing === "string") {
      ctx.addIssue({ code: "custom", path: ["events"], message: listing });
      return z.NEVER;
    }
    return listing;
  }),
  needs: { city: { value: LISTINGS.kbh!.path }, day: { value: "15-jan-2027" } },
});
