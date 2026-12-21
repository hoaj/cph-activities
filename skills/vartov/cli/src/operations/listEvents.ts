// From captures/event-list/GET-kalender.shape.json: the calendar page, server-rendered, with the filter "Vartov". It holds
// every coming event at once ("Vis flere" only unfolds them), soonest first, with a day and a month but no year.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

export default defineOperation({
  name: "GET /kalender",
  effect: "read",
  rest: { method: "GET", path: "/kalender", query: (v) => ({ type: v.type }) },
  html: {
    fields: {
      events: {
        each: "article.item",
        in: 'section[data-component="list"]',
        fields: {
          url: { css: "a.item__content", attr: "href" },
          title: ".item__title",
          day: ".item__media__date",
        },
      },
    },
  },
  variables: z.object({ type: z.string().min(1) }),
  response: z.object({
    events: z.array(z.object({ url: z.string().min(1), title: z.string().min(1), day: z.string().nullable() })),
  }),
  needs: { type: { value: "vartov" } },
});
