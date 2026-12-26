import { z } from "zod";
import { CITIES, citiesOf, CITY_HELP, type CityId } from "../../../../cities";
import { defineCommand, inputFailure } from "../runtime/command";
import { ACCOUNTS } from "../lib/accounts";
import { collect, type Found } from "../lib/collect";
import { llmFrom } from "../lib/read";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s, "no such date");
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Copenhagen" });
const fold = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const row = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  date: z.string().min(1),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  venue: z.string().nullable(),
  address: z.string().nullable(),
  area: z.string().min(1),
  priceDKK: z.number().nullable(),
  priceText: z.string().nullable(),
  free: z.boolean().nullable(),
  soldOut: z.null(),
  cancelled: z.boolean(),
  url: z.string().min(1),
  account: z.string().min(1),
  ticketUrl: z.null(),
  description: z.string().nullable(),
});

/** The account's own place, unless the post names another. */
function placeOf({ account, event }: Found): { venue: string | null; address: string | null } {
  const own = { venue: account.venue ?? null, address: account.address ?? null };
  if (!event.venue) return own;
  const [a, b] = [fold(event.venue), fold(account.venue ?? "")];
  return b && (a.includes(b) || b.includes(a)) ? own : { venue: event.venue, address: null };
}

/** The post's text when it is about this event alone, else its words about it, when they are the post's; a place's own post about several (a month's poster) says what they are, a guide's does not. */
function textOf({ account, post, event, alone }: Found): string | null {
  if (alone) return post.text;
  if (event.words && fold(post.text ?? "").includes(fold(event.words))) return event.words;
  return account.venue ? post.text : null;
}

function rowsOf(f: Found, city: CityId): z.output<typeof row>[] {
  const { event } = f;
  const free = event.free === true || event.price === 0 ? true : event.price ? false : event.free;
  const price = free ? 0 : event.price;
  return event.dates.map((date) => ({
    id: `${f.id}-${date}`, title: event.title, date, time: event.time, endTime: event.endTime, ...placeOf(f), area: city,
    priceDKK: price, priceText: price ? `${price} kr.` : null, free, soldOut: null, cancelled: event.cancelled || /aflyst|cancell?ed/i.test(event.title),
    url: f.post.url, account: (event.account ?? f.account.user).toLowerCase(), ticketUrl: null, description: textOf(f),
  }));
}

export default defineCommand({
  name: "event list",
  summary:
    "Events that a few places and guides announce on Instagram only (in Copenhagen Rain Dogs, Ingolfs Kaffebar, Broens Gadekøkken, the clubs Jolene and Baggen, @cphevents' weekly list; in Svendborg 105 bar & køkken and Vinsted) on a day or period, soonest first: read by a model from each post's text and poster, each with date, start and price when the post gives them, place and a link to the post",
  args: z.object({
    from: isoDate.optional().describe("first date an event is on, YYYY-MM-DD (default: today)"),
    to: isoDate.optional().describe("last date an event is on, YYYY-MM-DD (default: the same as --from)"),
    query: z.string().optional().describe("words that must all be in the title, the venue or the text (any case, accents ignored)"),
    includeCancelled: z.boolean().default(false).describe("also events that their post says are cancelled"),
    city: z.enum(citiesOf(ACCOUNTS)).default("kbh").describe(CITY_HELP),
    limit: z.coerce.number().int().min(1).max(300).default(40).describe("most events to return (default 40)"),
  }),
  uses: [],
  output: z.object({ source: z.string(), events: z.array(row), total: z.number(), complete: z.boolean(), unreadable: z.number() }),
  run: async (args, { note }) => {
    const now = today();
    const from = args.from ?? now;
    const to = args.to ?? from;
    if (to < from) inputFailure("--to is before --from.");
    const llm = llmFrom(process.env);
    if (!llm) inputFailure("LLM_API_KEY is not set, so no model can read the posts: read them yourself with `instagram-posts post list --user <account>` (https://github.com/hoaj/instagram-posts-plugin).");
    const { found, whole, unread } = await collect(ACCOUNTS[args.city]!, llm!, process.env, note);

    const words = fold(args.query ?? "").split(" ").filter(Boolean);
    // a quiz on the month's poster and in a post of its own is one event: the post about it alone says most, then the newest
    const seen = new Map<string, (string | null)[]>();
    const events = [...found]
      .sort((a, b) => Number(b.alone) - Number(a.alone) || b.post.time.localeCompare(a.post.time))
      .flatMap((f) => rowsOf(f, args.city))
      .filter((r) => {
        const key = [r.date, fold(r.title), fold(r.venue ?? "")].join("\n");
        const times = seen.get(key) ?? [];
        // two starts are two showings; one without a start is the one that has
        if (times.some((t) => t === r.time || t === null || r.time === null)) return false;
        seen.set(key, [...times, r.time]);
        return true;
      })
      .filter((r) => r.date >= from && r.date <= to && (!r.cancelled || args.includeCancelled) && words.every((w) => fold(`${r.title} ${r.venue ?? ""} ${r.description ?? ""}`).includes(w)))
      .sort((a, b) => `${a.date} ${a.time ?? "99:99"} ${a.title}`.localeCompare(`${b.date} ${b.time ?? "99:99"} ${b.title}`));
    return {
      source: `Instagram posts of places and guides in ${args.city === "kbh" ? "Copenhagen" : CITIES[args.city].name}`,
      total: events.length,
      complete: whole && events.length <= args.limit,
      unreadable: unread,
      events: events.slice(0, args.limit),
    };
  },
});
