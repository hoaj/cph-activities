---
name: salsaacademy
description: Use when the user asks for salsa socials, Latin parties, salsa matinées or dance workshops at Copenhagen Salsa Academy (Vanløse, Copenhagen), or what is on there on a day, a weekend or in a period. Reads the school's own events calendar on copenhagensalsaacademy.dk: start time, entry price when stated, the event's text and its ticket link. Read only.
---
<!-- version: 0.62.1 -->

# salsaacademy

- `bin/salsaacademy` (`bin/salsaacademy.exe` on Windows) in this skill's folder is a CLI for https://copenhagensalsaacademy.dk; below, `salsaacademy` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `salsaacademy event list` | `[--from <from>]` first date an event starts on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event starts on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title (any case, accents ignored)<br>`[--include-cancelled]` also events the page marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Upcoming salsa socials, matinées and workshops at Copenhagen Salsa Academy (Vanløse, Copenhagen) on a day or period, soonest first, with start time, entry price when the page states it, the event's text and its ticket link |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Copenhagen Salsa Academy** (https://copenhagensalsaacademy.dk/events-kalender/). Name it when you present a row, and give the row's `ticketUrl` (the event has no page of its own; `url` is the calendar). One run is one load of the calendar page.

- `date` and `time` are when the event starts, as the calendar shows it. The text in `description` gives the evening's programme (pre-party, workshop, intro class, party), with its own times.
- **Prices are free text.** `priceMinDKK` and `priceMaxDKK` are the lowest and highest amounts the text states in kroner, across the party-only, online and door tiers. Read `priceText` before quoting a price: it says which tier is which. Null means the text states none (the calendar usually does not; the price is on the ticket page). `free` is true only when the text says the entry is free, not when one part of the evening is ("introtime – gratis").
- `venue` is the school, unless the title puts the evening elsewhere ("Palladium Salsa Night @ Folketeatret"): then it is that place. `address` is the event's own "Address:" line, else the school's (Kastanie Allé 20, 1. sal, 2720 Vanløse), or null for an evening elsewhere.
- **`soldOut`** is true only when the title or a line of its own says so, else null (unknown).
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- `complete: false` means something may be missing: the period takes in today (the calendar shows only coming events), the calendar's page may be cut (it shows 10 events or more) and the period reaches past its last one, `unreadable` counts cards that could not be read, or the `--limit` cut the list.
- The calendar holds only a few events a month (socials and Saturday matinées); an empty list is usual, not a failure.
- A recurring event may be on the calendar once, on its first date ("Hver anden søndag fra 10. januar"): its later dates are only in its `description`.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/salsaacademy` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `salsaacademy help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `salsaacademy login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `salsaacademy check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or signing up: never. Give the user `ticketUrl`.
- The school's weekly classes and courses: they are not on the calendar.
- Other dance nights and venues: use `kultunaut event list` and `billetto event search`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to Copenhagen Salsa Academy is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Copenhagen Salsa Academy is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Copenhagen Salsa Academy is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Copenhagen Salsa Academy is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- Copenhagen Salsa Academy's robots.txt disallows this part of the site. The CLI never sends `/wp-admin/*`; the user does it on the site.
- Copenhagen Salsa Academy's robots.txt disallows this part of the site. The CLI never sends `/wp-content/uploads/wc-logs/*`; the user does it on the site.
- Copenhagen Salsa Academy's robots.txt disallows this part of the site. The CLI never sends `/wp-content/uploads/woocommerce_transient_files/*`; the user does it on the site.
- Copenhagen Salsa Academy's robots.txt disallows this part of the site. The CLI never sends `/wp-content/uploads/woocommerce_uploads/*`; the user does it on the site.
<!-- never:end -->
