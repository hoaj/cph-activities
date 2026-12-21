---
name: dialektbar
description: "Use when the user asks for a pub quiz, music bingo, a brewer's visit (Mød bryggeren, a tap takeover) or another event at dialekt Beer Bar, a craft beer bar on Vesterbro (Viktoriagade 1, Copenhagen V), or what is on there on a day, a weekend or in a period. Reads the bar's own events page on dialektbar.dk: each event with its start, the price when the text gives one, and its whole text. Read only."
---
<!-- version: 0.74.0 -->

# dialektbar

- `bin/dialektbar` (`bin/dialektbar.exe` on Windows) in this skill's folder is a CLI for https://dialektbar.dk; below, `dialektbar` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `dialektbar event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the bar marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Upcoming events at dialekt Beer Bar (Viktoriagade 1, Vesterbro) on a day or period, soonest first: the Dialekt Quiz League, music bingo, Mød bryggeren tap takeovers and beer releases, with start, the price when the text gives one, and the event's whole text |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **dialekt Beer Bar** (https://dialektbar.dk/events/). Name it when you present a row, and give the row's `url`, which opens the events page at the event. One run is one load of that page, which lists every upcoming event the bar has put on its Untappd venue page: often only one or two, weeks apart.

- **The events:** the Dialekt Quiz League (a Tuesday at 19:30 about every third week, teams of at most four, a season of six quizzes, free to take part), and now and then a music bingo, Mød bryggeren (a brewery takes over the taps) or a beer release.
- **Each event is a row**, with its start in Copenhagen time. The page gives no end (`endTime` is null) and no ticket link (`ticketUrl` is null): the bar's events are mostly walk-in.
- **Prices:** the page has no price field. `priceText` is the line of the text that gives one: `Pris: 50 kr.` gives `priceDKK` 50, and `Det koster gratis at deltage!` gives `free` true. A free entry with a condition (for members, with a ticket) gives `free` null with its line; no such line gives all three null. Beer is always paid at the bar.
- **Left out:** an evening only for members (`Kun for medlemmer`), since the map lists only what is open to all. A member discount on a ticket is fine and kept.
- `description` is the event's whole text, line by line, the quiz's rules too.
- `soldOut` is true, and `cancelled` too, only when the title says so; the word is left out of `title`. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: `unreadable` counts rows in the period (or with no readable start) that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the list is of upcoming events).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/dialektbar` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `dialektbar help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `dialektbar login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `dialektbar check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a table, or the beer menu: the CLI reads only the events. Give the user https://dialektbar.dk/bookbord/ or https://dialektbar.dk/oel-menu/.
- Other bars' quizzes and bingo: use the guide's other sources, such as `kulturkbh event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a table, signing up or sending anything to dialekt Beer Bar is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking a table, signing up or sending anything to dialekt Beer Bar is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a table, signing up or sending anything to dialekt Beer Bar is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a table, signing up or sending anything to dialekt Beer Bar is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
