import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getEvent from "../operations/getEvent";
import { descriptionOf, endTimeOf, eventIdOf, priceOf, startOf } from "../lib/event-page";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export default defineCommand({
  name: "event show",
  summary:
    "One Facebook event's own page, read signed out: what `event list` lacks. The host's whole text (e-mail addresses and phone numbers replaced by [e-mail] and [telefon]), the start the page shows and its end time when it ends within a day, the price from the text's price line (\"Entré: 140 kr.\"; a price elsewhere in the text is not read) and the ticket link the host gave",
  args: z.object({
    url: z.string().min(1).describe("the event's link: a `url` from `event list`, or the number in it"),
  }),
  output: z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    description: z.string().min(1).nullable(),
    /** The start the page's times are of, Copenhagen's "YYYY-MM-DDTHH:MM": endTime belongs to it. */
    start: z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/).nullable(),
    endTime: hhmm.nullable(),
    price: z.object({ text: z.string().min(1), minDKK: z.number().nullable(), maxDKK: z.number().nullable(), free: z.boolean().nullable() }).nullable(),
    ticketUrl: z.string().url().nullable(),
    url: z.string().url(),
  }),
  uses: [getEvent],
  run: async (args, { call }) => {
    const id = eventIdOf(args.url);
    if (id === null) inputFailure("--url must be a Facebook event's link (https://www.facebook.com/events/<number>/) or its number; take it from `event list`.");
    const r = await call(getEvent, { id });
    // the page's own event: the one with the id asked for, else (a series' link) its only one
    const event = r.events.find((e) => e.id === id) ?? (r.events.length === 1 ? r.events[0] : undefined);
    if (!event || !r.title) inputFailure(`Facebook shows no event ${id} to a visitor who is not signed in: it is gone, or not public.`);
    const description = descriptionOf(event.event_description?.text);
    const ticket = event.event_buy_ticket_url;
    return {
      id: event.id,
      title: r.title,
      description,
      start: startOf(r.start),
      endTime: endTimeOf(r.start, r.end),
      price: priceOf(description),
      ticketUrl: ticket && /^https?:\/\//i.test(ticket) && URL.canParse(ticket) ? ticket : null,
      url: `https://www.facebook.com/events/${id}/`,
    };
  },
});
