---
name: parkrun
description: "Use when the user asks for parkrun in Copenhagen (Fælledparken, Amager Fælled, Amager Strandpark, Damhusengen), or for a free morning run or walk on a Saturday or an extra day such as New Year's Day. Reads parkrun.dk's own event pages: the coming dates of each event, its 09:00 start, cancellations and a link to the event's page. Read only."
---
<!-- version: 0.74.5 -->

# parkrun

- `bin/parkrun` (`bin/parkrun.exe` on Windows) in this skill's folder is a CLI for https://www.parkrun.dk; below, `parkrun` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `parkrun event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also runs parkrun has cancelled<br>`[--city <kbh>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--limit <n>]` most runs to return (default 40) | The parkruns in Copenhagen (Fælledparken, Amager Fælled, Amager Strandpark, Damhusengen) on a day or period: free, timed 5 km runs or walks every Saturday at 09:00 and on extra days such as New Year's Day, with cancellations and a link to the event's page |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/parkrun` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `parkrun help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `parkrun login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `parkrun check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## Which events

The four parkruns in Copenhagen and Frederiksberg are a fixed list in `cli/src/lib/events.ts` (`EVENTS`, by city): their names and points come from parkrun's events.json (https://images.parkrun.com/events.json, countrycode 23), read once on 2026-12-16 and kept to lat 55.61–55.74, lng 12.45–12.66. A new parkrun is one more line there. Svendborg has none (2026-12-26), so `--city` takes only `kbh`.

## When NOT to use

- Registering, results, a runner's own times or volunteering: the user does that on parkrun.dk (registration is free and gives the barcode for a time).
- parkruns outside Copenhagen (Lyngby, the rest of Denmark) and junior parkrun: not in the list.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- parkrun.dk is parkrun's own: the CLI only reads its event pages. The CLI never sends `POST /*`; the user does it on the site.
- parkrun.dk is parkrun's own: the CLI only reads its event pages. The CLI never sends `PUT /*`; the user does it on the site.
- parkrun.dk is parkrun's own: the CLI only reads its event pages. The CLI never sends `PATCH /*`; the user does it on the site.
- parkrun.dk is parkrun's own: the CLI only reads its event pages. The CLI never sends `DELETE /*`; the user does it on the site.
- Results and runners' pages hold people's data: the CLI reads only event dates and cancellations. The CLI never sends `/*/results/*`; the user does it on the site.
- Results and runners' pages hold people's data: the CLI reads only event dates and cancellations. The CLI never sends `/parkrunner/*`; the user does it on the site.
<!-- never:end -->
