---
name: nationalmuseet
description: "Use when the user asks for a guided tour (omvisning, rundvisning), a family tour, a tour in English or an event at Nationalmuseet, the National Museum of Denmark (Ny Vestergade 10, Copenhagen K), or the Victorian home Klunkehjemmet, or what is on there on a day or in a period within the next month. Reads the museum's own calendar on nationalmuseet.dk: each tour with its start and end, type and text, and the names of what is on all day. Read only."
---
<!-- version: 0.74.2 -->

# nationalmuseet

- `bin/nationalmuseet` (`bin/nationalmuseet.exe` on Windows) in this skill's folder is a CLI for https://nationalmuseet.dk; below, `nationalmuseet` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `nationalmuseet event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the type or the text (any case, accents ignored)<br>`[--limit <n>]` most events to return (default 40) | Guided tours and other events with a start time at Nationalmuseet (Ny Vestergade 10, Copenhagen K) on a day or period within the next month, soonest first: tours of the Victorian home Klunkehjemmet, family tours and tours in English, each start as a row with its end and text; what is on all day is only named |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Nationalmuseet** (https://nationalmuseet.dk). Name it when you present a row, and give the row's `url`. One run is one load of the calendar page.

- **Each start is a row**: a tour held at 11:00, 12:30 and 14:00 is three rows. Give the user one line with the starts. `endTime` is worked out from the length the calendar gives; null when it gives none.
- `types` is the museum's own: `Rundvisning` (in Danish), `Engelsk rundvisning` (in English), `Familierundvisning` (for families with children).
- **What is on all day** (exhibitions, the daily family games) is no row: `allDay` names it, for the days asked. For its hours and text, give https://nationalmuseet.dk/kalender.
- `signup` is true when the tour needs its own ticket or sign-up, beside the entrance to the museum. The calendar gives **no prices**: say "pris ikke oplyst" and give the `url`, which has them.
- `--query` searches the title, the type and the text.
- **The calendar shows about a month**: `shownTo` is its last day. `complete: false` means something may be missing: the period goes past `shownTo` or starts before today, `unreadable` counts entries that could not be read (say so instead of "no more"), or the `--limit` cut the list.
- A day with no rows may be one the museum is closed, such as most Mondays: the calendar leaves those out.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/nationalmuseet` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `nationalmuseet help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `nationalmuseet login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `nationalmuseet check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or signing up: never. Give the user the `url`.
- The museum's other houses (Frihedsmuseet, Frilandsmuseet, Krigsmuseet and others), which have calendars of their own: use `kultunaut event list` or `brugbyen event list`.
- Other museums' tours and exhibitions: use `kulturkbh event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to Nationalmuseet is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Nationalmuseet is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Nationalmuseet is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Nationalmuseet is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
