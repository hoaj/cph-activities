---
name: icc
description: "Use when the user asks for improv comedy, English-language comedy or an evening of laughs in Copenhagen, or what ICC – Improv Comedy Copenhagen (The ICC Theatre, Frederiksholms Kanal 2) plays on a day, a weekend or in a period. Reads ICC's own shows page on icc.culmas.io (the Culmas booking platform): start and end, venue, sold-out state, age limit, description and a link to the show's booking page. Read only."
---
<!-- version: 0.73.0 -->

# icc

- `bin/icc` (`bin/icc.exe` on Windows) in this skill's folder is a CLI for https://icc.culmas.io; below, `icc` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `icc event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the venue (any case, accents ignored)<br>`[--include-cancelled]` also shows marked as cancelled (the page takes a cancelled show off, so this changes nothing today)<br>`[--limit <n>]` most shows to return (default 40) | Upcoming English-language improv comedy shows of ICC – Improv Comedy Copenhagen (The ICC Theatre, Frederiksholms Kanal 2, Copenhagen K, and its other venues) on a day or period, soonest first, with start and end, venue, sold-out state, age limit, description and a link to the show's booking page |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/icc` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `icc help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `icc login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `icc check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking tickets or joining a waitlist: never. Give the user `url`, the show's booking page.
- Ticket prices: the shows page states none; the user sees them on the show's booking page.
- Courses and workshops at the ICC Training Centre: the shows page lists shows only.
- Other comedy and theatre: use `teaterbilletter`, `billetto event search` and `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking tickets, joining a waitlist or sending anything to ICC is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking tickets, joining a waitlist or sending anything to ICC is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking tickets, joining a waitlist or sending anything to ICC is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking tickets, joining a waitlist or sending anything to ICC is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
