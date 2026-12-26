---
name: tophaandbold
description: "Use when the user asks for a handball match in Copenhagen or Svendborg, live elite women's sport in a hall, or when København Håndbold (Kvindeligaen, Frederiksberg-Hallerne) or Ajax København (1. division, Bavnehøj Arena), or in Svendborg (`--city svendborg`) GOG (Herreligaen, Arena Svendborg) or GOG Dame Elite (1. division, Gudme), plays at home, on a day, a weekend or in a period. Reads the match programme of Danish top handball on tophaandbold.dk: opponent, start, hall, league and round, and the club's ticket shop when it has one. Read only."
---
<!-- version: 0.74.5 -->

# tophaandbold

- `bin/tophaandbold` (`bin/tophaandbold.exe` on Windows) in this skill's folder is a CLI for https://tophaandbold.dk; below, `tophaandbold` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `tophaandbold event list` | `[--from <from>]` first date a match is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date a match is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the league or the hall (any case, accents ignored)<br>`[--include-cancelled]` also matches the site marks as called off or postponed<br>`[--city <kbh\|svendborg>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--limit <n>]` most matches to return (default 40) | Top handball in Copenhagen on a day or period, soonest first: the league home matches of København Håndbold (women, Kvindeligaen, Frederiksberg-Hallerne) and Ajax København (women, 1. division, Bavnehøj Arena); or in another city with --city (Svendborg: GOG, men, Herreligaen, Arena Svendborg, and GOG Dame Elite, women, 1. division, in Gudme); with opponent, start, hall, league and round, and the club's ticket shop when it has one |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Tophåndbold** (https://tophaandbold.dk), the site of the Danish top handball leagues. Name it when you present a row, and give the row's `ticketUrl` when it has one, else its `url`. One run reads each club's season (two pages) and one document per home match in the period, which names the hall.

- Only **home matches of two clubs a city** are here: København Håndbold (women, Kvindeligaen) and Ajax København (women, 1. division), and with `--city svendborg` GOG (men, Herreligaen) and GOG Dame Elite (women, 1. division), as `<home> – <away>`. The season runs from late August to spring, with a break over Christmas; each club has a few home matches a month. Cup matches, training matches and GOG's European matches are not in the programme.
- **The hall:** `venue` is Frederiksberg-Hallerne or Bavnehøj Arena; in Svendborg, Arena Svendborg (GOG) or Phønix Tag Arena in Gudme (GOG Dame Elite). A home match moved to any other hall is left out, since those have been out of town (Greve); `elsewhere` names them (day and teams).
- **Prices:** the site gives none, so `priceDKK` and `priceText` are null. København Håndbold and GOG sell a ticket per match in their own shops (`ticketUrl`; `free` is false), so a season card is not needed. Ajax København and GOG Dame Elite publish no price: `free` is null, so say that the entrance is not known, never that it is free.
- `soldOut` is always null: the site does not say.
- `time` is the league's. TV may move a match, and the club's shop can show another day for a while: tell the user to check the ticket.
- `endTime` is null: a match takes about an hour and a half.
- **Called-off matches** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them. A postponed match simply gets its new day.
- `--query` searches the title, the league and the hall.
- `complete: false` means something may be missing: `unreadable` counts matches in the period (or with no readable day) that could not be read or have no hall yet (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/tophaandbold` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `tophaandbold help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `tophaandbold login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `tophaandbold check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets: never. Give the user the `ticketUrl`, which the user opens.
- Other matches: football at Parken is `parken event list`; away matches, other clubs, men's handball in Copenhagen, results and tables are on https://tophaandbold.dk, which the user opens.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to the league or a club is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to the league or a club is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to the league or a club is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to the league or a club is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's admin is not for this CLI. The CLI never sends `/admin*`; the user does it on the site.
<!-- never:end -->
