---
name: bellacenter
description: "Use when the user asks what is on at Bella Center (Bella Center Copenhagen, Ørestad): public fairs, festivals, sports and gaming events on a day or in a period, and with a flag its trade events and congresses. Reads Bella Center's own \"Kommende events\" page on bellacenter.dk: title, first and last day, description and a link to the organiser's page. Read only."
---
<!-- version: 0.73.0 -->

# bellacenter

- `bin/bellacenter` (`bin/bellacenter.exe` on Windows) in this skill's folder is a CLI for https://bellacenter.dk; below, `bellacenter` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `bellacenter event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--include-trade]` also trade events and congresses, which are not open to everyone<br>`[--include-cancelled]` also events the title marks as cancelled or postponed<br>`[--limit <n>]` most rows to return (default 40) | Coming public events at Bella Center Copenhagen (Ørestad) on a day or period: fairs, festivals, sports and gaming events open to everyone, one row per day of each event, soonest first, with its first and last day, description and a link to the organiser's page |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Bella Center Copenhagen** (https://bellacenter.dk). Name it when you present a row, and always give the row's `url`. One run is one load of the events page.

- **Few events, over several days.** The page lists a handful of public events a year, most of them fairs or festivals over two to four days. Each day of an event is its own row (`date`), with the whole span in `firstDate` and `lastDate`: tell the user the span once, not one line per day. An empty list is a real answer, not a failure.
- **No clock, price or ticket link.** The page gives none of them, so `time` is always null: send the user to `url`, the organiser's own page (or Bella Center's events page when the card has no link), for opening hours and tickets.
- **Trade events and congresses** (medical congresses, trade fairs for the industry) are left out unless you pass `--include-trade`: they are not open to everyone.
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them. Only the title says so, so `cancelled: false` is not a promise.
- `complete: false` means something may be missing: `unreadable` counts event cards that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or a day before it (the page lists only coming events, and drops one after its last day).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/bellacenter` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `bellacenter help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `bellacenter login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `bellacenter check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets: never. Give the user `url`.
- Exhibitors, stands and booking a hall: this reads only the events page.
- Other venues: use `kultunaut event list` and `billetto event search`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, searching or sending anything to Bella Center is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, searching or sending anything to Bella Center is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, searching or sending anything to Bella Center is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, searching or sending anything to Bella Center is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
