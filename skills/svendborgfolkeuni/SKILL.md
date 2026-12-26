---
name: svendborgfolkeuni
description: "Use when the user asks for a talk (foredrag, forelæsning) in Svendborg, or what Folkeuniversitetet i Svendborg (Svendborg Folkeuniversitet) has on a day, a week or in a period: world politics, society, cultural history, genealogy (slægtsforskning), or a science talk streamed live from Aarhus Universitet, at SEF (Fåborgvej 44) or Skallen (Møllergade 99). Reads the season's list on svendborgfolkeuniversitet.dk and each talk's own page: title, day, start, end, place, price, ticket link and text. Svendborg only. Read only."
---
<!-- version: 0.74.5 -->

# svendborgfolkeuni

- `bin/svendborgfolkeuni` (`bin/svendborgfolkeuni.exe` on Windows) in this skill's folder is a CLI for https://www.svendborgfolkeuniversitet.dk; below, `svendborgfolkeuni` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `svendborgfolkeuni event list` | `[--from <from>]` first date a talk is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date a talk is on, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also talks the site marks as cancelled or postponed<br>`[--limit <n>]` most talks to return (default 40) | The talks (foredrag) of Folkeuniversitetet i Svendborg on a day or period, soonest first: world politics, society, cultural history, genealogy, and science talks streamed live from Aarhus Universitet to a hall in Svendborg, each with its start, end, place, price, ticket link and text; anyone can come to one talk |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Folkeuniversitetet i Svendborg** (https://www.svendborgfolkeuniversitet.dk/). Name it when you present a row, and always give the row's `url`. One run is one load of the front page, with the season's list, and one of each talk's page in the period.

- **What there is:** about a dozen evening talks a season (spring and autumn), one to three hours long: its own at SEF, those of Danske Slægtsforskere Sydfyn at Skallen, and talks on science streamed live from Aarhus Universitet, seen together on a screen at SEF. Anyone can come to one of them.
- `date`, `time` and `endTime` are Copenhagen time.
- `venue` is the house, with the room when the page names it: «SEF (Auditoriet)». `venue` or `address` is null when the page does not give it. A place outside Svendborg Kommune is left out.
- **Prices:** `priceDKK` and `priceText` are the price for everyone; `description` says who pays less. `free` is true (with `priceDKK` 0) only when the page says that taking part is free. All three are null when it states no price: say so, never "free".
- **Tickets:** `ticketUrl` is the ticket seller's page (Place2Book), null when the talk has none: then one buys at the door, or just comes when it is free (`description` says which).
- `url` is the talk's own page, and `id` the last part of its address.
- `soldOut` is true when the site says so. The ticket seller, who knows the free seats, is not read.
- **Cancelled and postponed talks** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- A course of several days, sold whole, and what is only for members are left out. The site's menu also links talks of earlier seasons: they are not read.
- `complete: false` means something may be missing: `unreadable` counts talks in the period (or with no readable day) that could not be read, or whose page gives another day than the list; the `--limit` cut the list; the list is empty, as between two seasons; or the period takes in today or earlier (the list may drop tonight's once it is over).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/svendborgfolkeuni` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `svendborgfolkeuni help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `svendborgfolkeuni login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `svendborgfolkeuni check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying a ticket or signing up for the newsletter: never. Give the user the row's `ticketUrl` or `url`, where they do it themselves.
- Folkeuniversitetet in another town: the CLI reads only Svendborg's own site.
- Anything else in Svendborg: use `kammerateriet event list`, `sundbryg event list` or `kultunaut event list --city svendborg`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying a ticket, signing up for the newsletter or sending anything to Folkeuniversitetet is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying a ticket, signing up for the newsletter or sending anything to Folkeuniversitetet is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying a ticket, signing up for the newsletter or sending anything to Folkeuniversitetet is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying a ticket, signing up for the newsletter or sending anything to Folkeuniversitetet is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
