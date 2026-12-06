// From captures/availability-list/GET-companies-id-upcoming.shape.json (GET /companies/:id/upcoming), the call the
// booking widget on a venue's event page makes. It answers a company's times from `from` (to `to`, else about 30 days),
// by date, each with the seats left; `experienceIds` (comma-separated) keeps only those experiences.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const slot = z.object({
  id: z.string().min(1) /* the experience's id */,
  name: z.string(),
  time: z.string().regex(/^\d{2}:\d{2}/),
  endTime: z.string().nullish(),
  availableSeats: z.object({ total: z.number() }),
  totalSeats: z.object({ total: z.number() }).nullish(),
  displayPrice: z.number().nullish(),
});

export default defineOperation({
  name: "GET /companies/:id/upcoming",
  effect: "read",
  rest: {
    method: "GET",
    path: "/companies/:id/upcoming",
    query: (v) => ({ language: "da", filterLanguages: "", from: v.from, to: v.to, experienceIds: v.experienceIds }),
  },
  variables: z.object({
    id: z.string().regex(/^[0-9a-f]{32}$/),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    experienceIds: z.string().optional(),
  }),
  // Folkehuset Absalon, whose event pages show the widget
  needs: { id: { value: "9cb90a4674d340d1962b92603c06db31" }, from: { value: new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" }) } },
  response: z.object({ items: z.array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), times: z.array(slot) })) }),
});
