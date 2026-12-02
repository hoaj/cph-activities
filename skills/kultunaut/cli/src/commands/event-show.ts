import { z } from "zod";
import { defineCommand, inputFailure } from "../runtime/command";
import getEvent from "../operations/getEvent";
import site from "../site";
import { allRepaired } from "../lib/encoding";
import { eventId, homeOf, pageText, parsePrice, pointOf } from "../lib/page";
import { parseTimes } from "../lib/when";

const orNull = (s: string | null) => s || null;

export default defineCommand({
  name: "event show",
  summary:
    "One event's own page on KultuNaut: what `event list` lacks. Its address, coordinates, every showing that day, the price (only from the page's price line; a price in the text is not read), the organiser's own page (`home`, when the page links to it) and the whole text, with e-mail addresses and phone numbers replaced by [e-mail] and [telefon]",
  args: z.object({
    url: z.string().min(1).describe("the event's page: a `url` from `event list`, or the number in it (exactly one event)"),
  }),
  output: z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    genre: z.string().nullable(),
    venue: z.string().nullable(),
    address: z.string().nullable(),
    point: z.object({ lat: z.number(), lng: z.number() }).nullable(),
    when: z.string().nullable(),
    times: z.array(z.object({ time: z.string().min(1), endTime: z.string().nullable() })),
    price: z.object({ text: z.string().min(1), minDKK: z.number().nullable(), maxDKK: z.number().nullable(), free: z.boolean().nullable() }).nullable(),
    text: z.string().nullable(),
    url: z.string().min(1),
    home: z.string().nullable(),
  }),
  uses: [getEvent],
  run: async (args, { call }) => {
    const id = eventId(args.url);
    if (id === null) inputFailure("--url must be one event's page on kultunaut.dk (/perl/arrmore/…?ArrNr=<number>) or its number; take it from `event list`.");
    const page = allRepaired(await call(getEvent, { ArrNr: id }));
    if (!page.id) inputFailure(`KultuNaut has no event ${id}.`);
    return {
      id: page.id,
      title: page.title!,
      genre: orNull(page.genre),
      venue: orNull(page.venue),
      address: orNull(page.address),
      point: pointOf(page.lonlat ?? []),
      when: orNull(page.when),
      times: parseTimes(page.when, null),
      price: parsePrice(page.paragraphs),
      text: pageText(page.text ?? [], page.group ?? [], page.paragraphs),
      url: new URL(`/perl/arrmore/type-nynaut?ArrNr=${page.id}`, site.origin).toString(),
      home: homeOf(page.home, site.origin),
    };
  },
});
