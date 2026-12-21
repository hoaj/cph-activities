// From captures/event-list/GET-web-api-v1-group-id-website-activities.shape.json: the list the club's Events page
// (/da/activities) asks the Sportyfriends platform for. The page pages through it unfiltered; the same call takes
// `from` and `to` (YYYY-MM-DD, both days included) and `per_page`, so one request holds the period asked.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { CPH_CLOCK, PER_PAGE, toRow } from "../lib/events";

/** The club's group on the platform (kbhbadeklub.dk sets window.groupId = "36"). */
const GROUP = "36";
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });

const activity = z.object({
  id: z.string() /* numeric */,
  title: z.string(),
  // "Guest gus", "Guest sauna", "Member gus"
  category: z.string().nullish(),
  // on the clock of meta.timezone, no zone: 2026-12-22T19:00:00
  start: z.string(),
  end: z.string().nullish(),
  allDay: z.boolean().nullish(),
  // null in every row so far: the club has two saunas and the list does not say which
  location: z.unknown(),
  paid: z.boolean().nullish(),
  // DKK per person
  price: z.number().nullish(),
  full: z.boolean().nullish(),
  membersOnly: z.boolean(),
  guestsAllowed: z.boolean().nullish(),
});

export default defineOperation({
  name: "GET /web/api/v1/group/:id/website/activities",
  effect: "read",
  rest: {
    method: "GET",
    path: `/web/api/v1/group/${GROUP}/website/activities`,
    query: (v) => ({ from: v.from, to: v.to, per_page: String(PER_PAGE), page: v.page }),
  },
  variables: z.object({ from: z.string(), to: z.string(), page: z.string() }),
  response: z
    .object({
      data: z.array(activity),
      meta: z.object({ page: z.number(), lastPage: z.number(), timezone: z.string() }),
    })
    .superRefine((r, ctx) => {
      // The times have no zone: they are read as Copenhagen's only while the list says its clock is.
      if (!CPH_CLOCK.includes(r.meta.timezone)) ctx.addIssue({ code: "custom", path: ["meta", "timezone"], message: "the list's times are on another clock than Copenhagen's" });
      // An empty period is an empty list; activities none of which can be read are a changed answer.
      if (r.data.length > 0 && !r.data.some((e) => toRow(e) !== null)) ctx.addIssue({ code: "custom", path: ["data"], message: "no activity in the list has a start and a title" });
    }),
  needs: { from: { value: day(0) }, to: { value: day(13) }, page: { value: "1" } },
});
