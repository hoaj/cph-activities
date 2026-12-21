// From captures/event-list/GET-en-event.shape.json: the calendar in English: translations of
// the Danish entries, and the weekly guided tour in English, which the Danish one does not list.
import { z } from "zod";
import { defineOperation } from "../runtime/operation";
import { calendarFields, calendarPage } from "../lib/pages";

export default defineOperation({
  name: "GET /en/event/",
  effect: "read",
  rest: { method: "GET", path: "/en/event/" },
  html: { fields: calendarFields },
  variables: z.object({}),
  response: calendarPage,
});
