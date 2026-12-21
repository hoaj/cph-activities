---
name: amagerrecords
description: "Use when the user asks for a concert or another event at Amager Records, the second-hand record shop with a café and bar at Amagerbrogade 135 on Amager, Copenhagen, or what is on there on a day, a weekend or in a period: small concerts in the shop, often jazz, also cabaret and other acts. Reads the shop's ticket list on place2book: each event with start, ticket price, sold-out state, the act's text and its ticket page. Read only."
---
<!-- version: 0.73.1 -->

# amagerrecords

- `bin/amagerrecords` (`bin/amagerrecords.exe` on Windows) in this skill's folder is a CLI for Amager Records' ticket list on https://place2book.com (the shop's own site, https://amagerrecords.dk, holds no dates); below, `amagerrecords` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `amagerrecords event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title (any case, accents ignored)<br>`[--include-cancelled]` also events the shop marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Amager Records (Amagerbrogade 135, Amager), the second-hand record shop with a café and bar, on a day or period, soonest first: small concerts in the shop, often jazz, each with its start, ticket price, sold-out state, the act's text and the place2book ticket link |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Amager Records** (https://amagerrecords.dk), its tickets sold on place2book. Name it when you present a row, and give the row's `url`. One run is one request for the shop's whole list, which reaches a month or two ahead, and one more for each event it returns (its sale page: price and text). The shop is often between concerts: an empty list is normal, and the next concerts are often weeks away.

- **Each event is a row**: two concerts on one evening are two rows.
- `time` is when the concert starts; the doors open about half an hour before. `endTime` is always null: the list gives the start as the end.
- **The price** is the ticket's, in kroner, before place2book's fee: `priceText` names the fee (`100 kr. + 6,94 kr. gebyr`), or every ticket when there are several (`priceDKK` is then the lowest one above 0 kr. that is not a member's; a member's price is a discount beside them). `free` is true only when every ticket is 0 kr.; null when no ticket is on sale.
- `description` is the act's text from its sale page, as plain text.
- `soldOut` is true when place2book says so, for the event or for every ticket.
- `cancelled` is true only when the title says so; the word is left out of `title`. Cancelled events are left out unless you pass `--include-cancelled`.
- **Never a row**: an event that needs a membership (members only by its title, or every ticket for members), something sold for longer than a day (a season card), and an event the shop holds outside Københavns and Frederiksberg Kommune (by the postcode place2book gives).
- `--query` searches the title.
- `complete: false` means something may be missing: `unreadable` counts events in the period that could not be read (say so instead of "no more"), the `--limit` cut the list, the list was longer than one page, or the period takes in today (place2book drops an event once it has started).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/amagerrecords` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `amagerrecords help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `amagerrecords login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `amagerrecords check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets: never. Give the user the `ticketUrl`.
- The shop's opening hours, its records or buying a collection: the CLI reads only the dated events. Give https://amagerrecords.dk.
- Other concerts on Amager or in the city: use `kultunaut event list` or `billetto event list`, and the venues' own skills (`vega`, `mojo`, `jernbanecafeen`).
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets or joining a waiting list is the user's own, on place2book. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets or joining a waiting list is the user's own, on place2book. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets or joining a waiting list is the user's own, on place2book. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets or joining a waiting list is the user's own, on place2book. The CLI never sends `DELETE /*`; the user does it on the site.
- place2book's robots.txt disallows its event_api. The CLI never sends `/*/event_api*`; the user does it on the site.
- place2book's robots.txt disallows it, and it is a purchase. The CLI never sends `/*/purchase_completed_sales_workflow*`; the user does it on the site.
<!-- never:end -->
