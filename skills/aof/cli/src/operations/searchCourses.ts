// From captures/event-list/GET-api-Search-NewSearch.shape.json: the course list's own search, 24 courses a page, the
// soonest start first. Its facets name the postcodes to filter by, and the categories by their path.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { dayOf, TOWNS } from "../lib/events";

const category = z.object({ value: z.string().min(1), path: z.string().nullish() });
const card = z.object({
  id: z.string().min(1),
  url: z.string().min(1),
  title: z.string().min(1),
  location: z.string().nullable() /* the street, then the town: "Vestergade 23, Svendborg" */,
  startDate: z.string().nullable() /* 25. januar, 2027 */,
  fromTime: z.string().nullable(),
  toTime: z.string().nullable(),
  numberOfLessons: z.string().nullable() /* the meetings, which the course's page calls "mødegang"; its lessons are lessonLength */,
  price: z.number().nullable(),
});

export default defineOperation({
  name: "GET /api/Search/NewSearch",
  effect: "read",
  rest: {
    method: "GET",
    path: "/api/Search/NewSearch",
    // without the postcodes: every course in Denmark
    query: (v) => ({ filters: v.zipcodes && `computed_zipcode:${v.zipcodes.join(",")};`, page: String(v.page), hideOngoing: "true" }),
  },
  variables: z.object({ page: z.number().int().min(0), zipcodes: z.array(z.string().min(1)).min(1).optional() }),
  response: z
    .object({
      pageSize: z.number().positive(),
      totalCount: z.number(),
      facets: z.object({
        zipcodes: z.object({
          // "5700  Svendborg", and the large towns by name; an unknown one is no error to the search, which then finds nothing
          list: z.array(z.object({ key: z.string() })).refine((l) => Object.values(TOWNS).flat().every((t) => l.some((k) => k.key === t)), "a large town is no longer one entry"),
        }),
        categories: z.object({ list: z.array(category.extend({ children: z.array(category).nullish() })).min(1) }),
      }),
      cards: z.array(card),
    })
    .superRefine((page, ctx) => {
      // the command stops at the first course after the period
      const days = page.cards.flatMap((c) => dayOf(c.startDate) ?? []);
      if (days.some((d, i) => i > 0 && d < days[i - 1]!)) ctx.addIssue({ code: "custom", path: ["cards"], message: "the courses are not in the order of their start" });
    }),
  needs: { page: { value: 0 } },
});
