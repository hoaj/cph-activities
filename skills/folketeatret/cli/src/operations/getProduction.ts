// GET /da/buyingflow/tickets/:id/, a production's booking page, the page teaterbilletter.dk's bookingUrl opens. Written
// from the page as plain fetch gets it: there is no Capture, since Tixly answers the Capture's headless Chrome with 403.
// The page comes in two layouts. The list layout has a row per coming show (`tr.event-select`, its id in data-value),
// whose price cell says "Udsolgt!" when it is sold out. The calendar layout has no rows but assigns every coming show
// to `var events` in a script. #EventSelector holds either. A show leaves the page once it has started.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";

export default defineOperation({
  name: "GET /da/buyingflow/tickets/:id/",
  effect: "read",
  rest: { method: "GET", path: "/da/buyingflow/tickets/:id/" },
  html: {
    fields: {
      rows: {
        each: "tr.event-select",
        in: "#EventSelector", // in both layouts, with or without rows
        fields: {
          showId: { css: ":scope", attr: "data-value" },
          name: "td.name",
          date: "td.date", // "tir 15. dec 2026"
          time: "td.time", // "19:30"
          price: "td.price", // "Udsolgt!" when sold out
        },
      },
      events: { css: "script", jsVar: "events" },
    },
  },
  variables: z.object({ id: z.string().regex(/^\d+$/) }),
  // Floor, a monthly evening that runs from January to at least May 2027 (list layout)
  needs: { id: { value: "34139" } },
  response: z.object({
    rows: z.array(
      z.object({
        showId: z.string().regex(/^\d+$/),
        name: z.string().min(1),
        date: z.string().min(1),
        time: z.string().regex(/^\d{1,2}:\d{2}$/),
        price: z.string().nullable(),
      }),
    ),
    events: z
      .array(
        z.object({
          Id: z.number(),
          Name: z.string().min(1),
          DateOfShowStandard: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          TimeOfShowString: z.string().regex(/^\d{1,2}:\d{2}$/),
          SoldOut: z.boolean(),
          Cancelled: z.boolean(),
        }),
      )
      .nullable(), // null in the list layout
  }),
});
