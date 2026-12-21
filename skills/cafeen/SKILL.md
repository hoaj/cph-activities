---
name: cafeen
description: "Use when the user asks what is on at Caféen?, the student-run café-bar at Universitetsparken 15C on Nørre Campus (Copenhagen Ø), open to all - the pub quiz on Wednesdays, bingo, concerts, parties, Friday bars, game nights - or for a cheap bar night or a pub quiz in Copenhagen on a day or in a period. Reads the events on the site's front page, mirrored from its Facebook page: each with start, end and the event's page. Read only."
---
<!-- version: 0.74.0 -->

# cafeen

- `bin/cafeen` (`bin/cafeen.exe` on Windows) in this skill's folder is a CLI for https://cafeen.org; below, `cafeen` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `cafeen event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events marked as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Caféen?, the student-run café-bar at Universitetsparken 15C on Nørre Campus (Copenhagen Ø), on a day or period, soonest first: the Wednesday pub quiz, bingo, concerts, parties and Friday bars, with start, end and the event's page; open to all, so not the association's meetings or what is for members or one study's students only |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Caféen?** (https://cafeen.org). Name it when you present a row, and give the row's `url`. One run is one request for the front page's data (40 KB): the events the site mirrors from its Facebook page, the latest 25 by start (past ones too), and any written on the site itself.

- **Each time is a row**: a recurring Facebook event gives a row per time, each with its own `id` and page. The pub quiz is one event a week.
- **Prices:** Facebook events have no price. `free` is true (and `priceText` says it) only when the text says free entry with no condition ("fri entré"); on a condition ("fri entré for medlemmer") `free` is null with the text. Otherwise all three are null: do not say an event is free unless `free` is true. `ticketUrl` is always null.
- **Left out**, as hvaskerder takes only what is open to all: the association's own meetings (bestyrelsesmøde, generalforsamling), and events the text marks for members or for one study's students only ("kun for medlemmer", "only for chemistry students"). A Friday bar a study's association holds at Caféen? stays when the text does not say it is for them only. Events at a place outside Københavns and Frederiksberg Kommune, or at another place with no postcode, are left out too.
- Events written on the site itself carry only their day: `time` is null, and one over several days is a row for each day.
- The café closes over Christmas (and has few events in the holidays): an empty list then is right.
- `description` is the Facebook text on one line. `soldOut` and `cancelled` come from the title's words (`UDSOLGT`, `AFLYST`, `cancelled`) or Facebook's mark; the word is left out of `title`. Cancelled events are left out unless you pass `--include-cancelled`.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: `unreadable` counts events in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, the period takes in today or earlier, or the site shows a full 25 Facebook events and the earliest of them is not before the period (earlier ones may be cut off).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/cafeen` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `cafeen help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `cafeen login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `cafeen check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking the café, signing up, becoming a member or buying anything: never. Give the user the `url`.
- The café's menu, opening hours, webcam or news: the CLI reads only the events.
- Other bars and concerts: use the other sources of `cph-activities` (its guide skill routes them).
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Signing up, booking the café, buying anything or sending anything to Caféen? is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Signing up, booking the café, buying anything or sending anything to Caféen? is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Signing up, booking the café, buying anything or sending anything to Caféen? is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Signing up, booking the café, buying anything or sending anything to Caféen? is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's sign-in and admin are not for this CLI. The CLI never sends `/login*`; the user does it on the site.
- The site's sign-in and admin are not for this CLI. The CLI never sends `/admin*`; the user does it on the site.
- Becoming a member of Caféen? is the user's own, on the site. The CLI never sends `/member*`; the user does it on the site.
<!-- never:end -->
