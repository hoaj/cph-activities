// From captures/event-list/GET-api-Search-AvailableSeats.shape.json: the seats left on each of the courses asked for.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import searchCourses from "./searchCourses";

export default defineOperation({
  name: "GET /api/Search/AvailableSeats",
  effect: "read",
  rest: { method: "GET", path: "/api/Search/AvailableSeats", query: (v) => ({ courses: v.courses }) },
  variables: z.object({ courses: z.string().regex(/^\d+(?:,\d+)*$/) }),
  response: z.array(z.object({ umbracoId: z.number(), availableSeats: z.number().nullable(), showWaitList: z.boolean(), showIsClosed: z.boolean() /* no longer open for sign-up */ })),
  needs: { courses: { from: searchCourses.name, pick: (r) => r.cards[0]?.id } },
});
