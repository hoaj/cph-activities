---
name: cykom
description: "Use when the user asks for run clubs, social runs, group rides or other free drop-in sports activities in Copenhagen or Frederiksberg on a day, a weekend or in a period, as CYKOM lists them (explore.cykom.com). Reads CYKOM's public activity pages: start and end, meeting point when the text names one, organiser, capacity, cancelled state and the activity's page. Read only."
---
<!-- version: 0.74.5 -->

# cykom

- `bin/cykom` (`bin/cykom.exe` on Windows) in this skill's folder is a CLI for https://explore.cykom.com; below, `cykom` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `cykom event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also activities CYKOM marks as cancelled or postponed<br>`[--city <kbh\|svendborg>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--limit <n>]` most activities to return (default 40) | Public CYKOM activities in Copenhagen and Frederiksberg, or in another city with --city, on a day or period, soonest first: free drop-in run-club runs, rides and other group activities, with start and end, meeting point when the text names one, organiser, capacity, state and the activity's page |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/cykom` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `cykom help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `cykom login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `cykom check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Signing up for an activity: that is in CYKOM's app. Give the user `url`.
- Activities outside the city (for Copenhagen Lyngby, Gentofte and the rest of the world): left out. `--city svendborg` is answered from the same list, which had none there on 2026-12-26.
- Communities, missions and members: not read.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Signing up and anything else that changes data are the user's own, in CYKOM's app. The CLI never sends `POST /*`; the user does it on the site.
- Signing up and anything else that changes data are the user's own, in CYKOM's app. The CLI never sends `PUT /*`; the user does it on the site.
- Signing up and anything else that changes data are the user's own, in CYKOM's app. The CLI never sends `PATCH /*`; the user does it on the site.
- Signing up and anything else that changes data are the user's own, in CYKOM's app. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's robots.txt keeps robots out of its API: the skill reads only the public pages. The CLI never sends `/api/*`; the user does it on the site.
<!-- never:end -->
