---
name: theglobe
description: "Use when the user asks for a pub quiz in English, live music, or a party such as St. Patrick's Day at The Globe, the Irish pub at Nørregade 43 by Nørreport (Copenhagen K), or what is on there on a day or in a period. Reads the pub's own events page on the-globe.dk: Big Quiz Night every other Thursday, Guinness Pub Quiz, live music when there is any, with start, price per person and the pub's text. The football and rugby on its screens are left out. Read only."
---
<!-- version: 0.73.1 -->

# theglobe

- `bin/theglobe` (`bin/theglobe.exe` on Windows) in this skill's folder is a CLI for https://www.the-globe.dk; below, `theglobe` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `theglobe event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the category or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the pub marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Upcoming events at The Globe, the Irish pub at Nørregade 43 (Copenhagen K), on a day or period, soonest first: the pub quizzes in English, live music and parties such as St. Patrick's Day, with start, price and the pub's text; not the football and rugby on its screens |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **The Globe Irish Pub** (https://www.the-globe.dk). Name it when you present a row, and give the row's `url`. One run is two loads of the events page: its filters Live Music and Events, each with everything upcoming, usually a few months ahead.

- **Matches on the screens are not rows.** Most of the pub's page is football and rugby shown on TV: its filter Sports is never read, and an item titled as a match (`Chelsea Vs Aston Villa`) is left out where the pub files one under Events. An item the pub puts under no filter (some matches, its Christmas greeting on the days it is closed) is left out too. For what is on TV, give the user https://www.the-globe.dk/events/.
- `category` is the page's own filter: `Events` (quizzes, parties) or `Live Music`, which is often empty.
- `time` is the start. The page gives no end: `endTime` is always null.
- **Prices:** `priceDKK` is what the pub's text says coming costs per person (Big Quiz Night is 50 kr. in cash, at most five to a team). The other amounts in `description` are prizes. Null with `free` null means the text names no price: say so, do not call it free. `free` is true only when the text says the entrance is.
- `ticketUrl` is always null: the page links to no tickets. The pub books tables by phone or e-mail, which the user does.
- `url` is the events page: an event has no page of its own.
- `soldOut` is true, and `cancelled` too, only when the title says so; the word is left out of `title`. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- `--query` searches the title, the category and the text.
- `complete: false` means something may be missing: `unreadable` counts items in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the page is of upcoming events, and may drop tonight's once it has begun).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/theglobe` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `theglobe help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `theglobe login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `theglobe check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Football or rugby on TV: the CLI does not list the matches; the pub's events page does.
- Booking a table or a room: never. The user calls or writes to the pub.
- Quizzes and live music elsewhere: use `jernbanecafeen event list`, `rallys event list`, `absalon event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a table or a room, or sending anything to The Globe, is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking a table or a room, or sending anything to The Globe, is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a table or a room, or sending anything to The Globe, is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a table or a room, or sending anything to The Globe, is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
