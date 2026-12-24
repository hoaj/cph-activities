---
name: taphouse
description: "Use when the user asks for a pub quiz, a beer tasting, a tap takeover or what is on at Taphouse (Lavendelstræde 15, by the City Hall Square), the beer bar with 61 taps, on a day, a weekend or in a period. Reads the bar's own events page on taphouse.dk, which lists its Facebook events: the monthly quiz in Danish (60 kr. a head), the monthly blind beer tasting (tickets), and now and then a beer release or a Christmas beer day, with start, price, the event's text, the ticket link and the Facebook event. Read only."
---
<!-- version: 0.74.3 -->

# taphouse

- `bin/taphouse` (`bin/taphouse.exe` on Windows) in this skill's folder is a CLI for https://taphouse.dk; below, `taphouse` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `taphouse event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the title marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Upcoming events at Taphouse, the beer bar with 61 taps at Lavendelstræde 15 by the City Hall Square, on a day or period, soonest first: the monthly pub quiz, the monthly blind beer tasting, tap takeovers and beer releases, with start, price, the event's text, the ticket link and the Facebook event |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Taphouse** (https://taphouse.dk/events). Name it when you present a row, and give the row's `ticketUrl` when it has one, else its `facebookUrl`, else its `url`. One run is one load of the events page, which carries every upcoming event (about ten months ahead).

- **What is on:** the quiz once a month, usually a Monday at 20:00 (registration and payment from 19:00, teams of up to 5, in Danish, sign-up on the Facebook event or just turn up); the blind tasting of 7 beers once a month, usually a Sunday at 16:00, about 2 hours, in Danish, with tickets bought ahead; now and then a release, a tap takeover or the Christmas beer day.
- `time` is the start the card gives; `endTime` only when it gives one (it rarely does: the text may say how long, "Varighed ca. 2 timer").
- **Prices:** `priceDKK` is the price per head the text gives (`60 kr. pr. deltager`), with the words in `priceText`; a gift card the winners get is no price. `free` is true only when the text says free entry; null when the text names no price (the tasting's is on the ticket page, which the CLI does not read).
- **Each event is a row**, and two on one day are two rows. `id` is the Facebook event's with the day and the start.
- **Members only:** an event the text keeps for members alone is left out (hvaskerder takes only what anyone can pay for or join for free); a member discount is fine.
- `url` opens the events page at the card: the events have no page of their own on the site. `facebookUrl` is the Facebook event, where the quiz's sign-up is.
- The page gives the day without a year: the year is the one in which that day is that weekday, near today.
- `soldOut` is true, and `cancelled` too, only when the title says so; the word is left out of `title`, and so are the emoji the titles end on. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: `unreadable` counts cards in the period (or with no readable day) that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the page lists upcoming events, and may move today's to its past events once it is under way).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/taphouse` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `taphouse help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `taphouse login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `taphouse check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets, signing up for the quiz or booking a table: never. Give the user the `ticketUrl` or the `facebookUrl`, which the user opens; never fetch them.
- The beer list, the opening hours or the bar's own private tastings for groups (`/oelsmagning`): the CLI reads only the events page.
- Other bars' quizzes and beer events: use `jernbanecafeen event list`, `rallys event list` or `absalon event list`, or what `kultunaut event list` and `billetto event search` list.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, booking a table, signing up or sending anything to Taphouse is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, booking a table, signing up or sending anything to Taphouse is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, booking a table, signing up or sending anything to Taphouse is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, booking a table, signing up or sending anything to Taphouse is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
