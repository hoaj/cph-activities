// From captures/event-list/GET-root.shape.json: the front page itself, server-rendered, carries the
// events section ("Begivenheder / Upcoming Events"). Every coming event is one li.note-item with its
// columns in a fixed order: date, "Tid: HH:MM", title, text, place, "Pris : …". The list always ends
// with an empty li, and shows no event once its day has passed.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

const item = z.object({
  title: z.string().nullable(),
  cols: z.array(z.string().nullable()),
  link: z.string().nullable(),
});

export default defineOperation({
  name: "GET /",
  effect: "read",
  rest: { method: "GET", path: "/" },
  html: {
    fields: {
      items: {
        each: "li.note-item",
        in: "ul.note-grid", // on the page even with no events: it then holds only the empty li
        fields: {
          title: "h4.note-title",
          cols: { css: ".col", all: true },
          link: { css: "a.btn", attr: "href" },
        },
      },
    },
  },
  variables: z.object({}),
  response: z.object({ items: z.array(item) }),
});
