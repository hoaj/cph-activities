---
name: tivoli
description: "Use when the user asks what is on in Tivoli (Vesterbrogade 3, Copenhagen V) on a day, a weekend or in a period, or when a park event is: the Christmas and New Year's fireworks, the illuminations on the lake, Santa's house (Julemanden), the light installations and the other events included in the entrance. Reads Tivoli's own events programme on tivoli.dk: one row a day per event, at its first start, with the day's other starts and the price. Read only."
---
<!-- version: 0.71.1 -->

# tivoli

- `bin/tivoli` (`bin/tivoli.exe` on Windows) in this skill's folder is a CLI for https://www.tivoli.dk; below, `tivoli` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `tivoli event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events Tivoli marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on in Tivoli (Vesterbrogade 3, Copenhagen V) on a day or period, soonest first: the park's own events, such as the Christmas and New Year's fireworks, the illuminations on the lake, Santa's house and the light installations, one row a day at its first start (the day's other starts in the text), with the price; not concerts or theatre |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Tivoli** (https://www.tivoli.dk/program/events). Name it when you present a row, and give the row's `url`. One run is one request to the site's programme, which holds every event with a showing from `--from` on.

- **One row a day per event**, at its first start; `endTime` is that showing's end. An event shown several times an evening (the illuminations at 19.30, 20.30 and 21.30) is one row, and `description` ends with the other starts ("Også kl. 20.30 og 21.30."). Give the user all of them.
- Times are Copenhagen time. The fireworks are short (15 minutes): `time` is when they begin.
- **Prices:** `priceText` "Gratis med entré til Tivoli" means free *with a ticket to Tivoli*: `free` is null, never say it is free. An entrance ticket or a Tivolikort is needed. An event with its own price has it in `priceDKK` (null when it has a range, then `priceText` has both).
- `ticketUrl` is where the site sends you for a ticket, usually the Tivolikort or the entrance; `url` is the event's page.
- `venue` is always Tivoli; `description` names the spot in the park ("I Tivoli: Plænen.").
- A day the park is closed (such as 24 December) has no rows.
- `soldOut` is true, and `cancelled` too, only when the title says so; the word is left out of `title`. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: `unreadable` counts events in the period whose showings could not be read (say so instead of "no more"), the site sent fewer events than it said it has, the `--limit` cut the list, or the period takes in today or earlier.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/tivoli` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `tivoli help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `tivoli login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `tivoli check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or a Tivolikort, or signing in to Mit Tivoli: never. Give the user the `ticketUrl` or the `url`.
- Concerts, Fredagsrock and theatre in Tivoli (/program/musik, /program/teater), opening hours and rides: the CLI reads only /program/events. For concerts and shows, use the guide's other sources (`kultunaut event list`, `billetto event list`).
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets or a Tivolikort, signing in or sending anything to Tivoli is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets or a Tivolikort, signing in or sending anything to Tivoli is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets or a Tivolikort, signing in or sending anything to Tivoli is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets or a Tivolikort, signing in or sending anything to Tivoli is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
