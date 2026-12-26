// From captures/event-list/GET-events-id.shape.json. Polomaps' events in a city, server-rendered by Next.js: the data
// is in the page's `self.__next_f.push` scripts, the first 80 events whole (`initialEvents`) and the rest as titles
// with dates (`moreEvents`).
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { PATHS, readListing, type Listing } from "../lib/events";

export default defineOperation({
  name: "GET /events/:city",
  effect: "read",
  rest: { method: "GET", path: "/events/:city" },
  html: { fields: { scripts: { css: "script", all: true } } },
  variables: z.object({ city: z.string().regex(/^[a-z-]+$/) }),
  response: z.object({ scripts: z.array(z.string()) }).transform((page, ctx): Listing => {
    const listing = readListing(page.scripts);
    if (typeof listing === "string") {
      ctx.addIssue({ code: "custom", path: ["events"], message: listing });
      return z.NEVER;
    }
    return listing;
  }),
  needs: { city: { value: PATHS.kbh } },
});
