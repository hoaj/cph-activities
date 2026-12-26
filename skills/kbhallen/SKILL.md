---
name: kbhallen
description: "Use when the user asks for a concert, a show, stand-up or a sports night (MMA, darts) at K.B. Hallen (KB Hallen, Peter Bangs Vej 147, Frederiksberg), or what is on there on a day, a weekend or in a period. Reads the hall's own calendar on kbhallen.dk, about a year ahead: each event with doors, start, sold out or few tickets, its text and its page, where the tickets are sold. Read only."
---
<!-- version: 0.74.5 -->

# kbhallen

- `bin/kbhallen` (`bin/kbhallen.exe` on Windows) in this skill's folder is a CLI for https://kbhallen.dk; below, `kbhallen` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `kbhallen event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the line under it or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the calendar marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at K.B. Hallen (Peter Bangs Vej 147, Frederiksberg) on a day or period, soonest first: concerts, shows, stand-up and sport (MMA, darts), with doors, start, sold out, the event's text and its page, which sells the tickets; no price |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **K.B. Hallen** (https://kbhallen.dk). Name it when you present a row, and give the row's `url`: the event's page, whose button opens the ticket sale (Billetlugen). One run is one load of the calendar page, which carries every upcoming event, about a year ahead.

- **Each day is a row**: a festival over two days is two events in the calendar, each with its own `url`.
- `time` is the expected start and `doorsTime` when the doors open. When the calendar gives only the doors, `time` is the doors too; both are null when it gives neither (a festival). There is no end: `endTime` is always null.
- **Prices:** the site names none. `priceDKK`, `priceText`, `free` and `ticketUrl` are always null: say that the price is on the event's page, never that it is free. A row of `billetto` or `teaterbilletter` for the same event may have it.
- `subtitle` is the line under the title: the support bands, the name of the tour or the kind of event.
- `status` is the calendar's button: `Få billetter` (few left), `Venteliste` (sold out, with a waiting list), `Salgsstart 18.12 10:00` (when the sale starts, or started).
- `soldOut` is true for `Venteliste` or `Udsolgt`, on the button, under the title or in it. Null means only that the calendar does not say so.
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- `--query` searches the title, the line under it and the text.
- The calendar has only events open to all who buy a ticket: none needs a membership.
- `complete: false` means something may be missing: `unreadable` counts events that could not be read and may be in the period (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the calendar is of upcoming events, and may drop tonight's).
- The hall is often empty for weeks: an empty list with `complete: true` means nothing is announced.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/kbhallen` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `kbhallen help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `kbhallen login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `kbhallen check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or joining a waiting list: never. Give the user the `url`.
- Renting the hall, past events, or practical questions (parking, bags, access): give https://kbhallen.dk/praktisk-information/ or the site.
- Other halls and concert venues: use `vega event list`, `rust event list`, `parken event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to K.B. Hallen is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to K.B. Hallen is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to K.B. Hallen is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to K.B. Hallen is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
