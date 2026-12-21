---
name: rort
description: "Use when the user asks what is on at Rört (sauna, café and movement studio, Thoravej 35, Copenhagen NV) on a day, a weekend or in a period: community evenings, sauna rituals, workshops, courses, family classes and retreats. Reads Rört's own \"What's on\" page on rort.dk: start and end, category, price, sold-out or cancelled state, and links to the event and its booking. Read only."
---
<!-- version: 0.72.3 -->

# rort

- `bin/rort` (`bin/rort.exe` on Windows) in this skill's folder is a CLI for https://rort.dk; below, `rort` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `rort event list` | `[--from <from>]` first date an event starts on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event starts on, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also events Rört marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Upcoming events at Rört (sauna, café and movement studio, Thoravej 35, Copenhagen NV) on a day or period, soonest first: community evenings, sauna rituals, workshops, courses, family classes and retreats, with start and end, category, price, sold-out or cancelled state, and links to the event and its booking |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Rört** (https://rort.dk/events/). Name it when you present a row, and always give the row's `url`. One run is one load of the "What's on" page.

- `date` and `time` are when the event starts, in Copenhagen; `endDate` and `endTime` when it ends. A course or retreat over several days is one row on its first day, and `time` is null when the page gives only a date. `--from` and `--to` match the start date.
- `category` is the page's own tag: Community, Family, Workshop, Evening, Course & Training, or Retreat & Festival. **A Retreat & Festival row is held away from Rört** (in Sweden, so far), although `venue` is Rört: read `summary`, the card's own line ("30 Dec – 2 Jan · 4 days at Möllan, Sweden · with …"), for where and with whom.
- **Prices are member / non-member.** `priceDKK` is what a non-member pays (the booking offer's price, else the last amount on the card's price line); `priceText` is the line as shown ("Members free / 175 DKK", "Sign up", "Free · members only"). `free` is true only when the line says free without "members only", false with a stated amount, else null.
- `soldOut` is true when the booking offer is sold out. Cancelled and postponed events are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- `ticketUrl` is the booking page on Rört's booking system (rort.yogo.dk), which asks the user to sign in. Give it to the user and **never fetch it**.
- Open sauna hours, the morning café and regular classes are not on this page, so they are not rows.
- `complete: false` means something is missing: `unreadable` counts events whose card or date could not be read (say so instead of "no more"), the `--limit` cut the list, or the search reaches further back than the page's oldest event.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/rort` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `rort help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `rort login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `rort check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking, buying a membership or signing up: never. Give the user `ticketUrl` or `url`.
- Open sauna hours, the café and the class timetable: they are not on the events page; give the user https://rort.dk.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking, buying a membership, signing up or sending anything to Rört is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking, buying a membership, signing up or sending anything to Rört is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking, buying a membership, signing up or sending anything to Rört is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking, buying a membership, signing up or sending anything to Rört is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
