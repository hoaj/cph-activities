---
name: rundetaarn
description: "Use when the user asks about stargazing at the observatory on top of Rundetaarn, the Round Tower (Købmagergade 52A, Copenhagen K), a concert in its spiral ramp, a talk or another event there, or what is on at the tower on a day, a weekend or in a period. Reads the tower's own \"Det sker\" pages on rundetaarn.dk: each event and each observatory evening with start, end, room and price. Read only."
---
<!-- version: 0.72.0 -->

# rundetaarn

- `bin/rundetaarn` (`bin/rundetaarn.exe` on Windows) in this skill's folder is a CLI for https://www.rundetaarn.dk; below, `rundetaarn` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `rundetaarn event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the kind or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the tower marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Rundetaarn, the Round Tower (Købmagergade 52A, Copenhagen K) on a day or period, soonest first: concerts, talks and other events, and the evenings the observatory at the top is open for stargazing, each with start, end, room and price; not the exhibitions |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Rundetaarn** (https://www.rundetaarn.dk). Name it when you present a row, and give the row's `url`. One run reads the "Det sker" page and the own page of each event on it that is not an exhibition: a handful of requests.

- **Each showing is a row**: a concert held at 16:30 and again at 17:30 is two rows. Give the user one line with the starts.
- **The observatory** (`category` Astronomi, `room` Observatoriet) is one row per evening it is open: the weekdays its own text names ("hver mandag og tirsdag") within its season, leaving out the days the tower's opening hours say it is closed (24-25 December, New Year's Day) or closes before the evening. Stars and planets show only when the sky is clear; the observers talk about the dome and the telescope otherwise.
- `category` is the tower's own word for the event (Koncert, Astronomi, Foredrag); `room` is the room in the tower (Observatoriet, Bibliotekssalen) when the page names one.
- **Prices:** `priceText` is the tower's own. Most events are `Inkluderet i entré` or `Gratis når entré er betalt`: free *with a paid ticket to the tower*, so `free` is null and `priceDKK` too; never call them free. `priceDKK` is the event's own price when the page gives one. `free` is true only for what is open to all.
- `ticketUrl` is the tower's shop page for the event when its page links one; most events need only the entrance, bought at the door.
- `description` is the list's one line about the event; the event's page has the rest.
- The **exhibitions** are not rows: they run for months in the tower's opening hours. Give https://www.rundetaarn.dk/det-sker/ for those.
- `soldOut` is true, and `cancelled` too, only when the title or the price (`priceText` "UDSOLGT") says so; the word is left out of `title`. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- `--query` searches the title, the kind and the line.
- `complete: false` means something may be missing: `unreadable` counts events whose days could not be read, or that run over a period without naming their weekdays (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/rundetaarn` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `rundetaarn help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `rundetaarn login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `rundetaarn check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or signing up: never. Give the user the `ticketUrl` or the `url`.
- The tower's opening hours, the entrance price or its exhibitions: the CLI reads only the events.
- Other places: use `smk event list`, `nationalmuseet event list`, `kulturkbh event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to Rundetaarn is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Rundetaarn is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Rundetaarn is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Rundetaarn is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
