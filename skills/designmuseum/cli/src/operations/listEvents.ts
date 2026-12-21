// From captures/event-list/GET-event.shape.json: the museum's calendar, server-rendered,
// carries every upcoming event on one page.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { calendarFields, calendarPage } from "../lib/pages";

export default defineOperation({
  name: "GET /event/",
  effect: "read",
  rest: { method: "GET", path: "/event/" },
  html: { fields: calendarFields },
  variables: z.object({}),
  response: calendarPage,
});
