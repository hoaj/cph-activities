---
name: centralhjornet
description: "Use when the user asks what is on at Centralhjørnet, the gay bar in Kattesundet 18 (Copenhagen K, the world's oldest gay bar still open): a drag show, a revue or sing-along afternoon on its Store Scene, a Christmas evening, the daily draw of its Christmas package calendar or its Christmas and New Year lunch, on a day, a weekend or in a period. Reads the bar's own calendar page on centralhjornet.dk: each show with its date and start. Read only."
---
<!-- version: 0.72.3 -->

# centralhjornet

- `bin/centralhjornet` (`bin/centralhjornet.exe` on Windows) in this skill's folder is a CLI for https://www.centralhjornet.dk; below, `centralhjornet` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `centralhjornet event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the bar marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Centralhjørnet, the gay bar in Kattesundet 18, Copenhagen K, on a day or period, soonest first: drag shows, revue and sing-along afternoons, Christmas evenings, the daily draw of the Christmas package calendar and the lunches, each showing with its start, read from the bar's own calendar page |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Centralhjørnet** (https://www.centralhjornet.dk/kalender.aspx). Name it when you present a row, and give the row's `url`. One run is one load of the calendar page, which holds the next few weeks' shows and some that are over.

- The page is free text the bar writes by hand: a date column (`søndag` / `13/12` / `kl. 16:00`) beside a heading and a text. The year is the one that puts the date nearest today, and the weekday must match it.
- **Each showing is a row.** A block for a run of days (the Christmas package calendar: `alle dage 1.–24. december`, `alle dage kl. 19 undtagen 24. december kl. 23`) is a row a day, at its own hour on the day it names. Give the user one line for such a run.
- **Prices:** the page rarely names one and never says whether a show is free, so `free` is null; do not call a show free. `priceDKK` and `priceText` are set only when the text states an amount (the lunch's `kr. 595,- pr. person`).
- A table for a show is booked by mail, a lunch in the bar: `ticketUrl` is always null. The `description` says how.
- `soldOut` is true, and `cancelled` too, only when the heading says so; the word is left out of `title`. Cancelled shows are left out unless you pass `--include-cancelled`.
- `--query` searches the heading and the text.
- `complete: false` means something may be missing: `unreadable` counts blocks in the period (or with no readable date) whose date, hours or heading could not be read (say so instead of "no more"; never guess their day), the `--limit` cut the list, or the period takes in today or earlier (the bar may drop a show once it is over).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/centralhjornet` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `centralhjornet help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `centralhjornet login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `centralhjornet check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a table or a lunch: never. The user mails the bar or asks in the bar, as the row's `description` says.
- The bar's opening hours or its everyday bar evenings: the CLI reads only the calendar's shows.
- Other queer or LGBT+ venues: use `thepond event list`, or `kultunaut event list` and `billetto event search`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a table, signing up or sending anything to Centralhjørnet is the user's own, on the site or in the bar. The CLI never sends `POST /*`; the user does it on the site.
- Booking a table, signing up or sending anything to Centralhjørnet is the user's own, on the site or in the bar. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a table, signing up or sending anything to Centralhjørnet is the user's own, on the site or in the bar. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a table, signing up or sending anything to Centralhjørnet is the user's own, on the site or in the bar. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
