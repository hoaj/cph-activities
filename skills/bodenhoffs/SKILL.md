---
name: bodenhoffs
description: "Use when the user asks for a social run (Nytårsløbet, a fastelavnsbolle run), a saunagus at SaunaYard in Sydhavn, a baking course (lagkage, kransekage, fastelavnsboller), a Krummeklub event for children or the knitting club (Strikkeklub) of Bodenhoffs Bageri, the Copenhagen bakery chain, or what Bodenhoff holds on a day, a weekend or in a period. Reads the season's calendar on bodenhoffs.dk/events: each date with start, end, place, price per person and where to book; only events in Københavns or Frederiksberg Kommune. Read only."
---
<!-- version: 0.73.0 -->

# bodenhoffs

- `bin/bodenhoffs` (`bin/bodenhoffs.exe` on Windows) in this skill's folder is a CLI for https://www.bodenhoffs.dk; below, `bodenhoffs` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `bodenhoffs event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the category or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the calendar marks as cancelled<br>`[--limit <n>]` most events to return (default 40) | Events of Bodenhoffs Bageri in Copenhagen on a day or period, soonest first: its social runs from the shop on Torvegade, saunagus at SaunaYard in Sydhavn, baking courses and the children's Krummeklub in Valby, and the knitting club, each date with start, end, place, price per person and booking; only those in Københavns or Frederiksberg Kommune |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Bodenhoffs Bageri** (https://www.bodenhoffs.dk/events). Name it when you present a row, and give the row's `url` or `ticketUrl`. One run is one load of the events page, whose calendar holds the whole season (months ahead).

- **Each date is a row**, with its own `id`: a course held twice on one day is two rows. Give the user one line with the starts.
- `category` is the bakery's own word: `Løb og træning`, `Saunagus`, `Krummeklub` (for children, with one adult), `Strikkeklub`, `Kursus`, `Bryllupskagesmagning`.
- `venue` and `address`: the shop on Torvegade 50 (Christianshavn, the runs start there), the bakery in Valby (Skolegade 19A, courses and the knitting club), SaunaYard (Otto Busses Vej 7X, Sydhavn/Jernbanebyen) or Champagnekælderen. A run from shop to shop has its start as its place.
- **Prices** are per person and paid per time; there is no membership. `free` is true only for a price of 0 (a free run, still booked). `priceText` is "50 kr / person" as on the card.
- `ticketUrl` is the shop's list of events, where each is booked, or another site's ticket page when the event is sold there (a charity run, a tasting at Champagnekælderen). `url` is the events page.
- `description` is the text on the event's card, only for the next ten or so events (the cards the page shows); later ones have none. When the card's "Tidspunkt:" line gives another time than the calendar (a course at 9.30 in the calendar, "Kl. 15.00 til 16.00" in its text), `time` and `endTime` are null: tell the user the site gives two times.
- `soldOut` is true when the calendar says sold out or no places are left. Cancelled events are left out unless you pass `--include-cancelled`.
- **Left out:** events outside Københavns and Frederiksberg Kommune, events whose place does not tell (counted in `unreadable`), and any event only members may come to (hvaskerder shows only what is free or paid per time). The weekly Saturday run club and the monthly free Carb Runners Club are not in the calendar, so they are not here.
- `--query` searches the title, the category and the card's text.
- `complete: false` means something may be missing: `unreadable` counts events in the period (or with no readable date) that could not be read or placed (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the calendar is of upcoming events).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/bodenhoffs` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `bodenhoffs help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `bodenhoffs login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `bodenhoffs check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking, buying tickets or ordering bread and cakes: never. Give the user the `ticketUrl` or the `url`.
- The bakery's shops, opening hours or products: the CLI reads only the events calendar.
- Other saunagus or run clubs: use `sjaellandsgadebad event list`, `cykom event list` or `parkrun event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking, buying tickets, ordering or sending anything to Bodenhoffs Bageri is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking, buying tickets, ordering or sending anything to Bodenhoffs Bageri is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking, buying tickets, ordering or sending anything to Bodenhoffs Bageri is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking, buying tickets, ordering or sending anything to Bodenhoffs Bageri is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
