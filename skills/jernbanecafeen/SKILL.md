---
name: jernbanecafeen
description: "Use when the user asks for live music, a pub quiz or a cosy pub evening at Jernbanecaféen (Reventlowsgade 16, by Copenhagen Central Station), or what is on there on a day, a weekend or in a period. Reads the café's own calendar on jernbanecafeen.dk: start and end, the price when the text states one, the event's short text and a link to its page. Read only."
---
<!-- version: 0.72.1 -->

# jernbanecafeen

- `bin/jernbanecafeen` (`bin/jernbanecafeen.exe` on Windows) in this skill's folder is a CLI for https://www.jernbanecafeen.dk; below, `jernbanecafeen` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `jernbanecafeen event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the page marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Upcoming live music and pub quizzes at Jernbanecaféen (Reventlowsgade 16, by Copenhagen Central Station) on a day or period, soonest first, with start and end time, the price when the text states one, the event's short text and a link to its page |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Jernbanecaféen** (https://www.jernbanecafeen.dk). Name it when you present a row, and always give the row's `url`. One run is one load of the calendar page.

- Most evenings are live music from 19:00 to 22:00 (jazz, viser, sing-along) and a pub quiz on the third Tuesday of the month. `date` and `time` are when it starts, `endDate` and `endTime` when it ends, in Copenhagen time.
- **Prices are free text.** `priceMinDKK` and `priceMaxDKK` are the amounts the event's text states in kroner (the quiz costs a fee to join). Null means the text states none, which for the music evenings usually means no entry fee, but say "no price stated", not "free". `free` is true only when the text says the entry is free.
- `description` is the event's short text from the calendar, line by line. `--query` searches the title and that text.
- `ticketUrl` is always null: the café sells no tickets for these evenings.
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- The calendar sometimes lists one evening twice under two links; the same title at the same start is one row, and `duplicates` counts those left out.
- `complete: false` means something is missing: `unreadable` counts event cards that could not be read (say so instead of "no more"), the `--limit` cut the list, or the search reaches further back than the page's latest past events.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/jernbanecafeen` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `jernbanecafeen help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `jernbanecafeen login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `jernbanecafeen check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a table or signing up: never. Give the user the `url`.
- Other bars and venues: use `kultunaut event list`, `billetto event search` or `facebook event list`.
- Fetching the site's JSON or iCal formats (`?format=json`, `?format=ical`): robots.txt disallows them.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a table, signing up or sending anything to Jernbanecaféen is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking a table, signing up or sending anything to Jernbanecaféen is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a table, signing up or sending anything to Jernbanecaféen is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a table, signing up or sending anything to Jernbanecaféen is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- Jernbanecaféen's robots.txt disallows this part of the site. The CLI never sends `/api/*`; the user does it on the site.
- Jernbanecaféen's robots.txt disallows this part of the site. The CLI never sends `/search*`; the user does it on the site.
- Jernbanecaféen's robots.txt disallows this part of the site. The CLI never sends `/config*`; the user does it on the site.
- Jernbanecaféen's robots.txt disallows this part of the site. The CLI never sends `/account*`; the user does it on the site.
- Jernbanecaféen's robots.txt disallows this part of the site. The CLI never sends `/commerce/*`; the user does it on the site.
- Jernbanecaféen's robots.txt disallows this part of the site. The CLI never sends `/static/*`; the user does it on the site.
<!-- never:end -->
