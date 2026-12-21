// From captures/event-list/GET-event-get.shape.json: one event's own page on luma.com: its text, Luma's categories
// for it, and its ticket types, which tell whether only members of the host's calendar may come.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

export default defineOperation({
  name: "GET /event/get",
  effect: "read",
  rest: { method: "GET", path: "/event/get", query: (v) => ({ event_api_id: v.event }) },
  variables: z.object({ event: z.string().min(1) }),
  response: z.object({
    event: z.object({ api_id: z.string().min(1) }),
    // a rich-text document (ProseMirror): nodes with `text` or `content`
    description_mirror: z.unknown().nullish(),
    categories: z.array(z.object({ name: z.string() })).nullish(),
    sold_out: z.boolean().nullish(),
    ticket_types: z.array(z.object({ membership_restriction: z.unknown().nullish(), is_hidden: z.boolean().nullish(), is_disabled: z.boolean().nullish() })),
  }),
  needs: { event: { from: "GET /calendar/get-items", pick: (r) => r.entries.find((e: { event: { api_id?: string | null } }) => e.event.api_id)?.event.api_id } },
});
