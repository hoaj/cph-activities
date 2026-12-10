---
name: migogkbh
description: Use when the user asks what is on in Copenhagen on a day, a weekend or in a period, as MigogKBH's events calendar (migogkbh.dk/kalender) lists it: concerts, talks, markets, family, food and Christmas events, often small ones other calendars miss. Gives time, place (or only the district when the calendar names no house), categories, the cheapest ticket price and links to the event and its ticket seller. Single-day events only. Read only.
---
<<<<<<< HEAD
<!-- version: 0.37.2 -->
=======
<!-- version: 0.38.0 -->
>>>>>>> cb2d042 (add-skill: parken)

# migogkbh

- `bin/migogkbh` (`bin/migogkbh.exe` on Windows) in this skill's folder is a CLI for https://migogkbh.dk; below, `migogkbh` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `migogkbh event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also events whose title says they are cancelled<br>`[--limit <n>]` most events to return (default 40) | Events in MigogKBH's Copenhagen calendar (migogkbh.dk/kalender) on a day or period, soonest first: concerts, talks, markets, family and Christmas events, with time, place (or only the district when the calendar names no house), categories, the cheapest ticket price and links to the event and its ticket seller. Single-day events only: multi-day runs (exhibitions, Tivoli's season) are counted, not listed |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/migogkbh` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `migogkbh help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `migogkbh login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `migogkbh check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Exhibitions, seasons and other runs over several days (Tivoli's Christmas, a museum's show): the calendar gives them no per-day schedule, so the command only counts them in `skipped.severalDays`. Use `kulturkbh` or `kultunaut` for those.
- MigogKBH's articles and guides (migogkbh.dk/kategori/…): news, not a calendar.
- Buying tickets or signing up: never. Give the user `ticketUrl` or `url`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Signing up, commenting or sending anything to MigogKBH is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Signing up, commenting or sending anything to MigogKBH is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Signing up, commenting or sending anything to MigogKBH is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Signing up, commenting or sending anything to MigogKBH is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
