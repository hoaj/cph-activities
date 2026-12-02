import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getEvent, { ownEvent } from "../operations/getEvent";
import site from "../site";
import { describe, eventSlug } from "../lib/description";
import { addressOf, daysOf, homeOf, parsePrice, wholeText } from "../lib/page";

export default defineCommand({
  name: "event show",
  summary:
    "One event's own page on brugbyen.kk.dk: what `event list` lacks. Its price, venue and address, every day and time the page lists (`days`; none when it only gives a period), whether it is cancelled, the house's own page of the event (`home`, when the page links to it), `description` (the page's teaser, else its body, as plain text, at most 500 characters) and the whole `text`, both with e-mail addresses and phone numbers replaced by [e-mail] and [telefon]",
  args: z.object({
    url: z.string().min(1).describe("the event's page: a `url` from `event list`, or its path /det-sker/<slug> (exactly one event, on brugbyen.kk.dk)"),
  }),
  output: z.object({
    title: z.string().min(1),
    url: z.string().min(1),
    description: z.string().nullable(),
    text: z.string().nullable(),
    venue: z.string().nullable(),
    address: z.string().nullable(),
    price: z.object({ text: z.string().min(1), minDKK: z.number().nullable(), maxDKK: z.number().nullable(), free: z.boolean().nullable() }).nullable(),
    days: z.array(z.object({ date: z.string().min(1), time: z.string().nullable(), endTime: z.string().nullable() })),
    cancelled: z.boolean(),
    home: z.string().nullable(),
  }),
  uses: [getEvent],
  run: async (args, { call }) => {
    const slug = eventSlug(args.url);
    if (slug === null) inputFailure("--url must be an event page on brugbyen.kk.dk: /det-sker/<slug> or the full URL (take it from `event list`).");
    const page = await call(getEvent, { slug });
    const own = ownEvent.parse(page.settings.eventCalendar[page.nodeId]);
    return {
      title: page.title,
      url: new URL(`/det-sker/${encodeURIComponent(slug)}`, site.origin).toString(),
      description: describe(page.teaser, page.body),
      text: wholeText(page.teaser, page.body),
      venue: own.event_defaults.place?.trim() || null,
      address: /kontaktperson/i.test(page.heading ?? "") ? null : addressOf(page.street, page.postal, page.city, page.heading),
      price: parsePrice(own.event_defaults.price_value),
      days: daysOf(own.event_occurrences, page.dateText),
      cancelled: own.event_defaults.status_key === "cancelled",
      home: homeOf(page.home, site.origin),
    };
  },
});
