---
name: kultunaut
description: Use when the user asks what is on in Copenhagen (Københavns and Frederiksberg Kommune) on a day or in a period. KultuNaut is the broadest calendar (concerts, theatre, exhibitions, talks, sport, church, children), and every event links to its KultuNaut page. Its list gives no prices; `event show` reads one event's, with its address and whole text.
---
<!-- version: 0.74.5 -->

# kultunaut

- `bin/kultunaut` (`bin/kultunaut.exe` on Windows) in this skill's folder is a CLI for https://www.kultunaut.dk; below, `kultunaut` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `kultunaut event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: --from)<br>`[--area <area>]` another place than Copenhagen, by KultuNaut's own name: a municipality (Svendborg, Odense), a part of the country (Fyn) or a postal district; an unknown one is refused, with the names<br>`[--genre <genre>]` one genre from `genre list` (any case), e.g. musik, jazz, teater<br>`[--from-time <from-time>]` earliest start time, HH:MM; events with no start time are left out<br>`[--to-time <to-time>]` latest start time, HH:MM; events with no start time are left out<br>`[--exclude-kids]` leave out events KultuNaut tags for children (For børn, Børneteater, Baby/Barsel, Familiefilm, … Børn)<br>`[--include-ongoing]` also exhibitions and courses that started before --from<br>`[--all]` every event of one day, whatever --limit says: 20 to 50 requests, so only when the whole day is needed. Leaves out what lasts three days or more. `complete` is false when the list did not go on as expected, and rows may then be missing<br>`[--limit <n>]` most events to return (default 40) | Everything on in Copenhagen (Københavns and Frederiksberg Kommune), or in another part of Denmark with --area, on a day or period from KultuNaut, the broadest calendar, with a link to each event's page; `times` holds every showing that day; no prices (`event show --url <url>` reads one event's) |
| `kultunaut event show` | `--url <url>` the event's page: a `url` from `event list`, or the number in it (exactly one event) | One event's own page on KultuNaut: what `event list` lacks. Its address, coordinates, every showing that day, the price (only from the page's price line; a price in the text is not read), the organiser's own page (`home`, when the page links to it) and the whole text, with e-mail addresses and phone numbers replaced by [e-mail] and [telefon] |
| `kultunaut genre list` |  | The genres KultuNaut sorts events into, for `event list --genre` |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

- `event list` takes `--from`/`--to` (YYYY-MM-DD, default today), `--genre` (from `genre list`, any case), `--from-time`/`--to-time` (start times; events with no time are left out), `--limit`. Exhibitions and courses already running are left out unless `--include-ongoing`.
- `--all` is for a whole day's list only, when the answer needs every event of it. If `complete` is then false, say that some may be missing.
- `date`/`time`/`endTime` are parsed from `when`, the page's own text: if they look wrong, read `when`.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/kultunaut` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `kultunaut help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `kultunaut login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `kultunaut check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking or buying: never. Give the user the event's `url` (its KultuNaut page, which links on to the organiser).
- Prices of many events: KultuNaut's list shows none, and `event show` reads one event's page, for the few the answer needs. Use `billetto` or `kulturkbh` for prices in a list.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site. A day can hold 600+ events: narrow with `--genre`, `--from-time`/`--to-time` and `--limit` instead of reading them all (`--all` only when the answer needs every event of the day).
<!-- never:start -->
- Liking, rating (POST /nautlog) or submitting events is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Liking, rating (POST /nautlog) or submitting events is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Liking, rating (POST /nautlog) or submitting events is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Liking, rating (POST /nautlog) or submitting events is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
