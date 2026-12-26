// From captures/event-list/GET-events-copenhagen-id-id.shape.json (written by hand, as listDay's). The same day of the
// listing for some of MATO's categories, joined by `+` (an event with any of them), when the day has more events than
// its own page shows. Same page, same data.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { LISTINGS, readListing, type Listing } from "../lib/events";

export default defineOperation({
  name: "GET /events/:city/:day/:categories",
  effect: "read",
  rest: { method: "GET", path: "/events/:city/:day/:categories" },
  html: { fields: { scripts: { css: "script", all: true } } },
  variables: z.object({ city: z.string().regex(/^[a-z-]+$/), day: z.string().regex(/^\d{2}-[a-z]{3}-\d{4}$/), categories: z.string().regex(/^[a-z-]+(?:\+[a-z-]+)*$/) /* live-music+film */ }),
  response: z.object({ scripts: z.array(z.string()) }).transform((page, ctx): Listing => {
    const listing = readListing(page.scripts);
    if (typeof listing === "string") {
      ctx.addIssue({ code: "custom", path: ["events"], message: listing });
      return z.NEVER;
    }
    return listing;
  }),
  needs: { city: { value: LISTINGS.kbh!.path }, day: { value: "15-jan-2027" }, categories: { value: "live-music+film" } },
});
