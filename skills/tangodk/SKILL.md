---
name: tangodk
description: Use when the user wants to dance tango or see tango danced in Copenhagen or Frederiksberg, asks for a milonga or a practica, or what tango there is on a day, a weekend or in the coming weeks. Reads tango.dk's calendar of milongas (social evenings of Argentine tango) and practicas (practice sessions), such as Casa Milonga, Tangoamor in Kuppelsalen, Taba Tango, Tangoforeningens practica and Rub'a'Dub on Christiania, with start, end and place. Read only.
---
<!-- version: 0.74.5 -->

# tangodk

- `bin/tangodk` (`bin/tangodk.exe` on Windows) in this skill's folder is a CLI for tango.dk's calendar, which is kept at https://www.brownbearsw.com/cal/tangodk_mil_kbh; below, `tangodk` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `tangodk event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--city <kbh>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--query <query>]` words that must all be in the title, the kind (milonga, practica) or the venue (any case, accents ignored)<br>`[--include-cancelled]` also events the calendar marks as cancelled<br>`[--limit <n>]` most events to return (default 40) | Milongas and practicas (Argentine tango: social dance evenings and practice sessions) in Copenhagen and Frederiksberg on a day or period, soonest first, from tango.dk's calendar: start, end and place; the calendar shows five weeks from this week's Monday |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **tango.dk's calendar** (https://www.brownbearsw.com/cal/tangodk_mil_kbh). Name it when you present a row, and give the row's `url`. One run is one load of the calendar page, which shows five weeks from this week's Monday (`shownTo` is its last day).

- `kind` is `milonga`, a social evening with a DJ where people dance Argentine tango with each other, or `practica`, a looser session to practise, best with a partner.
- `time` and `endTime` are the calendar's; an `endTime` before `time` is past midnight, and `date` is the evening it began.
- **Price, DJ and whether there is an intro class are not in the rows:** `priceDKK`, `free`, `priceText` and `description` are always null, since the page does not give them. They stand on the page behind `url` (the event's own window on the calendar, or the organiser's page), which the user opens. Most milongas take an entrance at the door; say that the price is not known rather than guess.
- `venue` and `address` are kept in the CLI, by the evening's name, because the page gives none. An evening held elsewhere for once would show its usual place, so ask the user to check `url` before going. `address` is null on Christiania.
- `unplaced` names the evenings in the period whose place the CLI does not know, or whether they are in Copenhagen at all: they are no rows, and `complete` does not count them. Mention them with the calendar's address when the user wants every option.
- Left out: other towns (Køge, Roskilde, Malmø, Odense, Silkeborg and more), lessons and workshops, notices without hours, and evenings for members only.
- `soldOut` is true only when the calendar colours an evening as full.
- **Cancelled events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them, and mostly `time` is null. Evenings are often cancelled or moved at short notice, and around Christmas and in summer: the calendar itself says to look again before leaving.
- `complete: false` means something may be missing: `unreadable` counts evenings whose hours could not be read (say so instead of "no more"), the `--limit` cut the list, the period goes past `shownTo`, or it takes in today or earlier.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/tangodk` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `tangodk help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `tangodk login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `tangodk check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Price, DJ, text or later weeks: the CLI reads the calendar's plain page only, because the host's robots.txt keeps crawlers from its addresses with a query. Give the user the `url`; never fetch it.
- Tango lessons, courses and workshops, and tango in other towns: give the user https://www.tango.dk. The calendar is for all of Denmark, but `--city` takes only Copenhagen, the one city whose places the CLI knows.
- Salsa, bachata and other dances: use `salsavida event list` or `salsaacademy event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Adding or changing an event, and any setting of the calendar, is the editor's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Adding or changing an event, and any setting of the calendar, is the editor's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Adding or changing an event, and any setting of the calendar, is the editor's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Adding or changing an event, and any setting of the calendar, is the editor's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
