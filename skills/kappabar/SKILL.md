---
name: kappabar
description: "Use when the user asks for a themed pub quiz (a film, a series, a game, music), a gaming tournament or a night out at a gaming bar at Kappa Bar CPH (Rådhusstræde 4A, Indre By), or what is on there on a day, a week or in a period. Reads the bar's own events page on kappabar.dk: each event's title, day and start. Copenhagen only, not Kappa Bar's other bars. Read only."
---
<!-- version: 0.73.3 -->

# kappabar

- `bin/kappabar` (`bin/kappabar.exe` on Windows) in this skill's folder is a CLI for https://kappabar.dk; below, `kappabar` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `kappabar event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the programme marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Upcoming events at Kappa Bar CPH, the gaming bar at Rådhusstræde 4A in Indre By, on a day or period, soonest first: the weekly themed quiz (films, series, games, music; mostly Wednesdays at 19:00) and now and then a gaming tournament or a party, with title and start |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Kappa Bar CPH** (https://kappabar.dk/copenhagen/events/). Name it when you present a row, and always give the row's `url`. One run is one load of the events page.

- Nearly all are the weekly themed quiz, mostly Wednesdays at 19:00: the title is the theme (`Harry Potter Quiz`, `Dune Quiz`). Now and then a tournament (`World Cup FIFA Tournament`) or another evening (`Kappa 3 Kamp`, `Halloween Party`).
- The bar publishes about a month at a time, near the end of the month before: a later period with no rows is not announced yet. Say so instead of "nothing is on".
- The site may serve a copy of the page up to a week old: an event it has just added, moved or cancelled can be missing here, also with `complete: true`.
- `date` and `time` are the start in Copenhagen time. `time` is null when the page gives none. The page gives no end: `endTime` is always null.
- **Prices:** the page states none, so `priceDKK`, `free` and `priceText` are always null. Unknown, not free: say that the price is not stated.
- `description` is null unless the tile holds more than the title and the start. The page does not say how a quiz runs or in which language.
- **Table:** the bar takes table bookings for its events on the same page ("BOOK ET BORD"); the user books there. `ticketUrl` is always null.
- `url` opens the events page at the event: an event's own page holds nothing but its title.
- `soldOut` is true when the title says so; the word is left out of `title`.
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- The page names no membership for any event, so none is left out for one.
- `complete: false` means something may be missing: `unreadable` counts tiles in the period (or with no readable date) that could not be read, the `--limit` cut the list, the list has more pages than the one read, the page shows no list at all, or the period takes in today or earlier (the page is of upcoming events, and may drop tonight's once it has begun).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/kappabar` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `kappabar help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `kappabar login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `kappabar check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a table or a private party: never. Give the user the row's `url`, where they book themselves.
- Playing at the bar on an ordinary evening (its consoles, board games and menu): the CLI reads only events.
- Kappa Bar elsewhere than in Copenhagen: not covered.
- Other pub quizzes: use `jernbanecafeen event list`, `rallys event list` or `absalon event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a table, signing up or sending anything to Kappa Bar is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking a table, signing up or sending anything to Kappa Bar is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a table, signing up or sending anything to Kappa Bar is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a table, signing up or sending anything to Kappa Bar is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
