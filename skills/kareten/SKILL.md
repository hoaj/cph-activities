---
name: kareten
description: "Use when the user asks what is on at Restaurant Kareten or its cellar bar Kellervenner (Hollænderdybet 1, Amagerbro), or for a stand-up night, a bingo night, Burns Night or a ticketed Christmas Eve or New Year's Eve dinner on Amager, on a day, a weekend or in a period. Reads the restaurant's own calendar on kareten.dk: its ticketed events, with start, sold out, the price when the text gives it, the event's text and the ticket link. Read only."
---
<!-- version: 0.74.1 -->

# kareten

- `bin/kareten` (`bin/kareten.exe` on Windows) in this skill's folder is a CLI for https://kareten.dk; below, `kareten` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `kareten event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the category or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the calendar marks as cancelled or postponed<br>`[--limit <n>]` most events to return, and most event pages read (default 40) | Ticketed events at Restaurant Kareten and its cellar bar Kellervenner (Hollænderdybet 1, Amager) on a day or period, soonest first: stand-up nights, dildo bingo, Burns Night, the Christmas Eve and New Year's Eve dinners, with start, sold-out state, the price when the text gives it, the event's text and the ticket link; not ordinary table bookings |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Kareten** (https://kareten.dk/da/kalender/). Name it when you present a row, and give the row's `ticketUrl` (the restaurant's own shop) when it has one, else its `url`. One run is one load of the calendar plus one load of the page of each event in the period, at most `--limit` of them. The calendar is thin: one or two events a month.

- What it lists are the restaurant's **ticketed events**: a dinner with a programme (Christmas Eve, New Year's Eve, Burns Night), a stand-up night, a bingo night. Ordinary table bookings, Christmas lunches booked as a table and the bar's opening hours are no rows.
- `category` is the calendar's own: `Stand-Up`, `Banko`, `Jul og Nytår`, `Andet`.
- `venue` is `Kellervenner (Restaurant Kareten)` when the event's text says it is in the cellar bar, else `Restaurant Kareten`; the address is the same.
- `time` is the start the event's page gives. `endTime` is only there when the text gives a span for that start (`kl. 20–22`).
- **Prices:** the calendar states none. `priceDKK` and `priceText` come from the line of the event's text that states the price (`Det koster 125 kr. at deltage`, `Pris DKK 1.199,- per person`); the menu's dishes are not read. When the text has no such line both are null: the price is then only in the shop (`ticketUrl`). `free` is true only for a plain `Gratis entré`.
- `soldOut` is true when the title says `UDSOLGT`, or the text's first line is only `UDSOLGT` (`UDSOLGT – UDSOLGT – UDSOLGT`) or begins with it in capitals; `AFLYST` or `UDSKUDT` there makes `cancelled` true the same way.
- **Members only:** hvaskerder shows only what is free or paid per time, so an event the text calls for members only (`kun for medlemmer`, `medlemsaften`) is left out. None has been seen.
- `--query` searches the title, the category and the text.
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- `complete: false` means something may be missing: `unreadable` counts cards in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list or left event pages unread, or the period takes in today or earlier (the calendar is of upcoming events, and may drop today's).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/kareten` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `kareten help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `kareten login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `kareten check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or booking a table: never. Give the user the `ticketUrl` (shop.kareten.dk), which the user opens; never fetch it.
- The restaurant's menu, opening hours, Christmas lunch packages or the bar's screenings of football and handball: they are no dated events here. Point the user to https://kareten.dk.
- Other comedy, bars and concerts: use `knockknock event list`, `kultunaut event list` or the `cph-activities` guide.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets or gift cards, booking a table or signing up for the newsletter is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets or gift cards, booking a table or signing up for the newsletter is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets or gift cards, booking a table or signing up for the newsletter is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets or gift cards, booking a table or signing up for the newsletter is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
