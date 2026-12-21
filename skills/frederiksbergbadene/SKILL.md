---
name: frederiksbergbadene
description: "Use when the user asks for a saunagus (a guided sauna session, aufguss) or a spa evening in Frederiksberg, Gus-gus-gus in Frederiksberg Kurbad at Frederiksberg Svømmehal (Helgesvej 29), or what is on there on a day, a weekend or in a period. Reads Frederiksberg Badene's own booking list on Halbooking: each session with start, end, price, free places and the booking link, today and 30 days on. Read only."
---
<!-- version: 0.71.1 -->

# frederiksbergbadene

- `bin/frederiksbergbadene` (`bin/frederiksbergbadene.exe` on Windows) in this skill's folder is a CLI for https://frederiksbergbadene.halbooking.dk; below, `frederiksbergbadene` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `frederiksbergbadene event list` | `[--from <from>]` first date a session is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date a session is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also sessions the list marks as cancelled<br>`[--limit <n>]` most sessions to return (default 40) | Gus-gus-gus sessions in Frederiksberg Kurbad at Frederiksberg Svømmehal (Helgesvej 29, Frederiksberg) on a day or period, soonest first: 65 minutes in the spa bath with three guided saunagus, a single ticket bought online, each session with start, end, price, free places and the booking link; today and 30 days on |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Frederiksberg Badene** (https://frederiksbergbadene.halbooking.dk), the municipal baths of Frederiksberg. Name it when you present a row, and give the row's `url` (the baths' page about Gus-gus-gus) and `ticketUrl` (the booking list, where the user buys). One run is one load of the booking list, which holds the sessions from today and 30 days on; a later day cannot be read.

- **What it is:** Gus-gus-gus is 65 minutes in Frederiksberg Kurbad (the spa bath, without its salt-water pool) with three saunagus of about 10 minutes each led by a gus master, and the luxury changing rooms before and after. From 16 years. Usually at 17:00 on the days the kurbad is open.
- **Each session is a row**, with its own `id`; two sessions on one day are two rows.
- **Prices:** `priceDKK` is the single ticket's price as the list shows it (195 kr. in December 2026, 201 kr. from January 2027), bought online only (`Kun onlinekøb`). No membership is needed. A session that has already begun shows no price: `priceDKK`, `free` and `priceText` are null then.
- `description` holds the list's line about the session and its free places when read (`12 ledige pladser`). `soldOut` is true when no place is left; it is never false, only null.
- Sessions the list marks as only for members or subscribers are left out: the map lists only what anyone can pay for once. Cancelled sessions are left out unless you pass `--include-cancelled`.
- Both of the baths' places are in Frederiksberg Kommune; today every session is at Frederiksberg Svømmehal.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: `unreadable` counts sessions in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, the period takes in today (a session leaves the list once it is over), it reaches past the list's last day, or the list has a further page to load.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/frederiksbergbadene` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `frederiksbergbadene help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `frederiksbergbadene login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `frederiksbergbadene check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a session or buying a ticket: never. Give the user the `ticketUrl`.
- Plain swimming, the kurbad's ordinary opening hours, floating, swimming lessons and team classes: the CLI reads only the Gus-gus-gus list. Give https://frederiksbergbadene.frederiksberg.dk for those.
- Other saunagus: use `sjaellandsgadebad event list` for Sjællandsgade Bad and `rort event list` for Rört.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking or buying a ticket, signing in or sending anything to Frederiksberg Badene's booking is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking or buying a ticket, signing in or sending anything to Frederiksberg Badene's booking is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking or buying a ticket, signing in or sending anything to Frederiksberg Badene's booking is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking or buying a ticket, signing in or sending anything to Frederiksberg Badene's booking is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
