---
name: nordatlantens
description: "Use when the user asks for something Nordic in Copenhagen, about Iceland, Greenland or the Faroe Islands: an author evening in the literary salon NordOrd, a concert, a talk, a knitting workshop, the Nordatlantiske Filmdage, Arktisk Festival, Pakhusstrik or another event at Nordatlantens Brygge (Strandgade 91, Christianshavn), or what is on there on a day, a weekend or in a period. Reads the house's own calendar on nordatlantens.dk: each showing with start, end, price, the text and the ticket link. Read only."
---
<!-- version: 0.74.3 -->

# nordatlantens

- `bin/nordatlantens` (`bin/nordatlantens.exe` on Windows) in this skill's folder is a CLI for https://www.nordatlantens.dk; below, `nordatlantens` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `nordatlantens event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the kind or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the house marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Nordatlantens Brygge (Strandgade 91, Christianshavn), the house of Iceland, Greenland and the Faroe Islands in Copenhagen, on a day or period, soonest first: author evenings in the literary salon NordOrd, concerts, talks, workshops and festivals (film, knitting, books), with start, end, price, the text and the ticket link; not the exhibitions |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Nordatlantens Brygge** (https://www.nordatlantens.dk). Name it when you present a row, and give the row's `url`. One run is one load of the calendar and one of each event's page in the period; the calendar holds about ten events, two or three a month, up to a year ahead.

- **Each showing is a row**: when the page sells a ticket to each of several showings (a ball at 12.30 and at 15.00, a play on two evenings), each is a row with its own `ticketUrl`, and `endTime` is null.
- **Festivals** (`category` is `Festival`) are a row for each day from `firstDate` to `lastDate`. `time` is null unless the text gives hours for every day: say "see the programme" and give the `url`. The programme is often published only weeks before, and Christianshavns Bogfestival is all over the quarter, not only in the house.
- **Prices:** `priceText` is the house's own. Of two amounts (`60 / 80 kr`) the lower is for members of Nordatlantens Venner, and `priceDKK` is the higher, which anyone pays. `free` is true only for what is free to all, also when it asks for a sign-up; `Gratis adgang med kulturpas` is null, since the pass is paid. No price given is null, not free.
- `ticketUrl` is the ticket seller, mostly Billetto; null when there is no ticket button.
- `description` is the teaser and the page's whole text, with the language: some events are in Icelandic or English.
- **Left out:** the exhibitions (give https://www.nordatlantens.dk/aktuelt), notices of the house's opening hours ("Åbent mellem jul og nytår"), what only members may come to, and what the house holds outside Københavns and Frederiksberg Kommune.
- An event the page places elsewhere has that place as `venue`, and `address` null when the page gives none.
- `soldOut` is true when the title, the teaser, the price or the ticket button says so; the word is left out of `title`. Null is unknown. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- `--query` searches the title, the kind and the text.
- `complete: false` means something may be missing: `unreadable` counts items that may be in the period but could not be read (say so instead of "no more"), the `--limit` cut the list, the period holds more than 20 events, or it takes in today or earlier (the calendar is of what is on and what comes).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/nordatlantens` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `nordatlantens help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `nordatlantens login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `nordatlantens check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or signing up: never. Give the user the `ticketUrl` or the `url`; never fetch the ticket page.
- The exhibitions, guided tours for groups, the café and the opening hours: the CLI reads only the events.
- Other talks, readings and concerts: use `kulturkbh event list`, `billetto event search` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to Nordatlantens Brygge is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Nordatlantens Brygge is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Nordatlantens Brygge is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Nordatlantens Brygge is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
