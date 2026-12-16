// From the event's "Fremtidig vagtplan" page (/<event>/futureroster/), read as HTML: the page itself holds the roster.
// Only the table's header is read: its cells are the coming dates the event is held ("19. dec. 2026"; the first is empty).
// The table's body names the volunteers: it is never read, kept or printed.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

export default defineOperation({
  name: "GET /:event/futureroster/",
  effect: "read",
  rest: { method: "GET", path: "/:event/futureroster/" },
  html: {
    fields: {
      dates: { css: "table#rosterTable > thead th", all: true },
    },
  },
  variables: z.object({ event: z.string().regex(/^[a-z0-9-]+$/) }),
  // The header's empty first cell is there whenever the table is: none means the roster moved.
  response: z.object({ dates: z.array(z.string()).min(1) }),
  needs: { event: { value: "faelledparken" } },
});
