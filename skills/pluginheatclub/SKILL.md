---
name: pluginheatclub
description: "Use when the user asks for a saunagus (a guided sauna session) at Plugin Heat Club in Copenhagen (Sydhavn, Amager or 1 Hotel in Krystalgade), such as its Deep, Peak and Club sessions or kids' sauna, on a day, a weekend or in a period. Reads the public schedule of its booking system: each session with start, end, the ticket price and whether it is sold out. Read only."
---
<!-- version: 0.74.5 -->

# pluginheatclub

- `bin/pluginheatclub` (`bin/pluginheatclub.exe` on Windows) in this skill's folder is a CLI for the sessions of https://pluginheatclub.com, which its pages read from the booking system Mariana Tek; below, `pluginheatclub` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `pluginheatclub event list` | `[--from <from>]` first date a session is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date a session is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the place or the text (any case, accents ignored)<br>`[--include-cancelled]` also sessions the club has cancelled<br>`[--limit <n>]` most sessions to return (default 40) | Saunagus and events at Plugin Heat Club in Copenhagen (Sydhavn, Amager and 1 Hotel in Krystalgade) on a day or period, soonest first: each session with start, end, the price of a single ticket and whether it is sold out |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Plugin Heat Club**; name the place (`venue`) when you present a row, and give its `ticketUrl`, the session's page in the booking system, where the user signs in and books.

- **Each session is a row**, about 15 a day over three places. Give the user one line per place with the starts.
- **Kinds:** Deep is calm (breathing, body scan), Peak is hot and intense, Club is a sober party with a DJ or a theme. `in Danish` is in the title of those held in Danish; the others are mostly in English.
- `priceDKK` is the single ticket for the session, tax included; events cost more than the ordinary gus. Several tickets at once and memberships are cheaper per session.
- One ticket for the kids' sauna covers a child (6 to 16) and an adult: `description` says so.
- `soldOut` is true when no place is left.
- `cancelled` is true for a session the club has cancelled; such sessions are left out unless you pass `--include-cancelled`.
- `--query` searches the title, the place and the text (`peak sydhavn`, `danish`).
- `complete: false` means something may be missing: `unreadable` counts sessions that could not be read, or the `--limit` or the answer's first page cut the list.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/pluginheatclub` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `pluginheatclub help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `pluginheatclub login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `pluginheatclub check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a session, buying a ticket or a membership: never. Give the user the `ticketUrl`.
- Who has booked, private sessions, and the user's own bookings.
- Other saunas: `yogo event list` (seven studios), `inipi event list`, `sjaellandsgadebad event list`, `saunasvala event list`, `rort event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a session, buying a ticket or a membership, or sending anything to Plugin Heat Club is the user's own, on its booking page. The CLI never sends `POST /*`; the user does it on the site.
- Booking a session, buying a ticket or a membership, or sending anything to Plugin Heat Club is the user's own, on its booking page. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a session, buying a ticket or a membership, or sending anything to Plugin Heat Club is the user's own, on its booking page. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a session, buying a ticket or a membership, or sending anything to Plugin Heat Club is the user's own, on its booking page. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
