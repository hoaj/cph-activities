---
name: tapperietbrus
description: "Use when the user asks what is on at Tapperiet BRUS (BRUS), To Øl's brewpub and bar at Guldbergsgade 29F on Nørrebro, Copenhagen, on a day, a weekend or in a period: DJ nights on Fridays and Saturdays, beer days such as Baltic Porter Day, beer releases, the street party. Reads the bar's own events calendar on tapperietbrus.dk: each event with start, end, price and a link to its page. Read only."
---
<!-- version: 0.74.0 -->

# tapperietbrus

- `bin/tapperietbrus` (`bin/tapperietbrus.exe` on Windows) in this skill's folder is a CLI for https://tapperietbrus.dk; below, `tapperietbrus` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `tapperietbrus event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events whose title says they are cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Tapperiet BRUS, To Øl's brewpub on Guldbergsgade on Nørrebro, on a day or period, soonest first: DJ nights on Fridays and Saturdays, beer days such as Baltic Porter Day, beer releases and the street party, each with start, end, price and a link to the event's page. Closing notices, the weeks-long Christmas menu and members-only sessions are left out |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Tapperiet BRUS** (https://tapperietbrus.dk). Name it when you present a row, and give the row's `url`. One run is usually one request to the bar's calendar (50 events a page; it holds a dozen or so a year).

- **The rhythm**: DJs in the bar on most Fridays and Saturdays, 22:00 to 02:00, and a few beer events through the year. The calendar can be empty for weeks: around Christmas and New Year it can be (in 2026 there was none from 21 December until Baltic Porter Day on 16 January). Say that plainly instead of guessing at the usual DJ nights.
- **A night that ends by 06:00 is one row on its evening**: a DJ night from 22:00 to 02:00 is dated the Friday, with `endTime` 02:00. An event of several days (the street party, Thursday to Sunday) is one row per day, each with the hours the calendar gives for the whole run; the `id` is the event's and the day's.
- `time` and `endTime` are null for an all-day event (Baltic Porter Day): the calendar gives no hours, and the event's page may say more later.
- **Prices**: `priceText` is the calendar's own cost field, empty for most events (entry to the bar is usually free, but the calendar does not say so: `free` is then null, never say it is free). `Free` alone is `free: true`, an amount alone is `priceDKK`; anything else is only the text.
- `category` is the bar's own (`DJ Lineup`, `Special Events`), or null.
- `ticketUrl` is the event's own link when the calendar gives one on another site; null for most.
- `description` is the event's text on one line, at most 500 characters.
- `soldOut` is true, and `cancelled` too, only when the title says so; the word is left out of `title`. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- **Left out, never rows**: a notice that the bar is closed (`CLOSED FOR A PRIVATE EVENT`), an offer that runs for more than a week such as the Christmas menu (`Christmas at Brus`, a julefrokost menu from November to 23 December: a menu is no event), a session for members only (hvaskerder shows only what is free or paid per time; a member discount is fine), and anything at a place outside Københavns and Frederiksberg Kommune. `area` is always `cph`.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: `unreadable` counts events in the period that could not be read (say so instead of "no more"), the paging stopped, the `--limit` cut the list, or the period takes in today (the calendar may drop an event once it has started).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/tapperietbrus` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `tapperietbrus help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `tapperietbrus login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `tapperietbrus check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a table, the Christmas menu or the opening hours: give https://tapperietbrus.dk. The CLI reads only the events calendar.
- The bar's Facebook or Instagram (bruscph): the CLI does not read them.
- Other bars and beer events: use `rallys event list` or `kulturkbh event list`; RUST next door on Guldbergsgade is `rust event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a table, buying tickets or sending anything to Tapperiet BRUS is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking a table, buying tickets or sending anything to Tapperiet BRUS is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a table, buying tickets or sending anything to Tapperiet BRUS is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a table, buying tickets or sending anything to Tapperiet BRUS is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
