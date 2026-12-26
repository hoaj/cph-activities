---
name: luma
description: "Use when the user asks for a meetup, a talk, a free social run (Kani Runners, Dear World's run club, a New Year's run), a quiz or bar night, a launch or another one-off event in Copenhagen or Frederiksberg that is announced on Luma (luma.com), or what Luma lists there on a day, a weekend or in a period. Reads Luma's own Copenhagen page and the calendars of Kani bakery, Dear World and Zoku Copenhagen: each event with start, end, place, price, text and its Luma page. Read only."
---
<!-- version: 0.74.5 -->

# luma

- `bin/luma` (`bin/luma.exe` on Windows) in this skill's folder is a CLI for Luma (https://luma.com), read through its API at https://api.luma.com; below, `luma` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `luma event list` | `[--from <from>]` first date an event starts on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event starts on, YYYY-MM-DD (default: the same as --from)<br>`[--city <kbh>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events whose title says they are cancelled<br>`[--limit <n>]` most events to return (default 40) | Events on Luma in Copenhagen and Frederiksberg on a day or period, soonest first: Luma's Copenhagen page (meetups, talks, social runs, quizzes) and the calendars of Kani bakery (Kani Runners on Tuesday mornings), Dear World (runs, quizzes, bar nights) and Zoku Copenhagen; each event with start, end, place, price, text and its Luma page; not online events, nor ones only for members |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Luma** (https://luma.com), the event pages hosts make there. Name it when you present a row, and give the row's `url`. One run asks for Luma's Copenhagen page (https://luma.com/copenhagen, the events Luma picks for the city), the three calendars below, a page at a time until the period is passed, and then each event of the period for its text and its tickets: about four requests plus one per event.

- **What is in it:** the Copenhagen page (meetups, talks, launches, now and then a social run) and the calendars of **Kani Events** (Kani bakery, Vesterbrogade 196: Kani Runners, a free 5 km run on Tuesdays at 07:00), **Dear World** (an international community: a run club every other Thursday from 25hours Hotel Paper Island, quizzes and bar nights) and **Zoku Copenhagen** (the apartment hotel's rooftop, Amagerfælledvej 108). It is no full list of Luma's events in the city: Luma shows only a handful on its Copenhagen page. Zoku's calendar also links to events other hosts sell on other sites (Eventbrite, Billetto, a form); Luma has no price for those and does not say who may come, so they are left out: see https://luma.com/zokucopenhagen.
- **Only Københavns and Frederiksberg Kommune:** an event counts by the postcode in its address (1000-2450, 2500, 2700, 2720). Online events, events abroad (Dear World also hosts in Hamburg), events just outside (2770 Kastrup, 2900 Hellerup) and events whose address Luma hides until you register are left out.
- **Only events open to all:** an event whose every ticket needs a membership of the host's calendar is left out. A ticket for all beside one for members is fine, but the row then has no price, since Luma's may be the members'. An event the host must approve you for is in the list; registering is on its Luma page.
- **Each event is a row**, also each Tuesday's Kani Runners: Luma makes one event per date. `time` and `endTime` are Copenhagen time; an event that ends after midnight has an `endTime` of the next morning, and one that lasts more than a day is a row on its first day with no `endTime`.
- **Prices:** `free` is true when registering is free (the Kani run's breakfast after, 60 kr., is bought on the day: the text says it); `Gratis eller op til 300 kr.` has dearer tickets beside the free one. A paid ticket's `priceDKK` is its lowest price, and `priceText` gives the range (`1.499-2.000 kr.`). A price in another currency has no `priceDKK`.
- `point` is the place's coordinates as Luma has them. `categories` are Luma's own (`Running`, `Games`, `AI`, `Food & Drink`).
- `soldOut` is true when Luma says the event is full (a waitlist may be open on its page). `cancelled` is true only when the title says so, and such events are left out unless you pass `--include-cancelled`; Luma usually removes a cancelled event.
- `ticketUrl` is the event's Luma page, where one registers or buys a ticket.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: `unreadable` counts events of the period that could not be read (say so instead of "no more"), a list had more pages than the CLI reads, the `--limit` cut the list (`total` then counts the events it did not check too), or the period takes in today or earlier (the lists hold coming events and drop one once it is over).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/luma` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `luma help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `luma login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `luma check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Registering for an event or buying a ticket: never. Give the user the `url`.
- Events outside Copenhagen and Frederiksberg, online events, or events only for members of a calendar: the CLI leaves them out. `--city` takes no other city, since Luma has a page for no other Danish one.
- Other running clubs and runs: use `cykom event list`, `parkrun event list` or `kulturkbh event list` too (Founders Running Club, also on Luma, reaches the map through kulturkbh).
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Registering, buying tickets, subscribing to a calendar or sending anything to Luma is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Registering, buying tickets, subscribing to a calendar or sending anything to Luma is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Registering, buying tickets, subscribing to a calendar or sending anything to Luma is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Registering, buying tickets, subscribing to a calendar or sending anything to Luma is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
