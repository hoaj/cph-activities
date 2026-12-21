// From captures/event-list/GET-cal-tangodk_mil_kbh.shape.json: the calendar page itself, server-rendered by Calcium
// (Brown Bear Software), five weeks from this week's Monday in one table. Only the plain page: see site.ts.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { readCalendar } from "../lib/calendar";

const cell = z.object({
  colspan: z.string().nullable(),
  rowspan: z.string().nullable(),
  day: z.string().nullable() /* …?Op=ShowDay;Date=2027-01-02, in a week's header */,
  banner: z.string().nullable() /* there when the entry runs over more than one day */,
  events: z.array(
    z.object({
      class: z.string().nullable() /* CalEvent c_Milonga has_details */,
      time: z.string().nullable() /* 19:00 - 23:59 */,
      link: z.string().nullable() /* JavaScript:PopupWindow (…), or the organiser's page */,
      lines: z.array(z.string()).nullable(),
    }),
  ),
});

export default defineOperation({
  name: "GET /cal/tangodk_mil_kbh",
  effect: "read",
  rest: { method: "GET", path: "/cal/tangodk_mil_kbh" },
  html: {
    fields: {
      timezone: ".tz-label",
      rows: {
        each: "tr.DayHeaderRow, tr.DayRow",
        in: "table.CalBlock",
        fields: {
          class: { css: ":scope", attr: "class" },
          cells: {
            // a cell of the week, not one of the small table a banner is drawn with
            each: "td[colspan]",
            in: ":scope",
            fields: {
              colspan: { css: ":scope", attr: "colspan" },
              rowspan: { css: ":scope", attr: "rowspan" },
              day: { css: '.DayNumber a[href*="Date="]', attr: "href" },
              banner: { css: "td.Bannered", attr: "class" },
              events: {
                each: ".CalEvent",
                in: ":scope",
                fields: {
                  class: { css: ":scope", attr: "class" },
                  time: ".TimeLabel",
                  link: { css: "a", attr: "href" },
                  lines: { css: ":scope", lines: true },
                },
              },
            },
          },
        },
      },
    },
  },
  variables: z.object({}),
  response: z
    // the hours are written in the calendar's time zone, which a visitor may change; null when the page names none
    .object({ timezone: z.literal("Europe/Copenhagen").nullable(), rows: z.array(z.object({ class: z.string().nullable(), cells: z.array(cell) })).min(1) })
    .superRefine((page, ctx) => {
      if (!readCalendar(page.rows)) ctx.addIssue({ code: "custom", path: ["rows"], message: "the calendar's table is not whole weeks of seven days" });
    }),
});
