---
name: basketligaen
description: "Use when the user asks for a basketball match in Copenhagen or Svendborg, live top sport in a hall in the evening or at the weekend, or when BC Copenhagen (Nørrebrohallen, Valbyhallen) or in Svendborg (`--city svendborg`) Svendborg Rabbits (Arena Svendborg) plays at home in Basketligaen, on a day, a weekend or in a period. Reads the match programme of Denmark's top men's basketball league on basketligaen.dk: opponent, start, hall and the club's ticket shop, play-offs included. Read only."
---
<!-- version: 0.74.5 -->

# basketligaen

- `bin/basketligaen` (`bin/basketligaen.exe` on Windows) in this skill's folder is a CLI for https://www.basketligaen.dk; below, `basketligaen` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `basketligaen event list` | `[--from <from>]` first date a match is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date a match is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the hall (any case, accents ignored)<br>`[--include-cancelled]` also matches called off (the site marks none, so this changes nothing)<br>`[--city <kbh\|svendborg>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--limit <n>]` most matches to return (default 40) | Top men's basketball in Copenhagen on a day or period, soonest first: BC Copenhagen's home matches in Basketligaen (Nørrebrohallen, Valbyhallen), play-offs included; or in another city with --city (Svendborg: Svendborg Rabbits, Arena Svendborg); with opponent, start, hall and the club's ticket shop |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Basketligaen** (https://www.basketligaen.dk), the site of Denmark's top men's basketball league. Name it when you present a row, and give the row's `ticketUrl`, else its `url`, the match's own page. One run reads the season's parts, then each part's whole programme (two requests; three once the play-offs are on).

- Only **home matches of one club a city** are here: BC Copenhagen, and with `--city svendborg` Svendborg Rabbits, as `<home> – <away>`. The season runs from September to spring, then the play-offs (`slutspil` in the `description`) to May; a club has a few home matches a month. Cup matches, the women's league and training matches are not on the site.
- **The hall:** `venue` is Nørrebrohallen or Valbyhallen (BC Copenhagen plays in both, so always say which), or Arena Svendborg, which the league calls by its sponsor's name, Rise Sparekasse Arena. A home match moved to any other hall is left out, since it may be out of town; `elsewhere` names it (day and teams).
- **Prices:** the site gives none, so `priceDKK` and `priceText` are null. Both clubs sell a ticket per match in their own shops (`ticketUrl`: BC Copenhagen's at Billetto, the Rabbits' at Boldbillet; `free` is false), so a season card is not needed; the shop has the prices, children's too.
- `soldOut` is always null: the site does not say.
- `time` is when the match starts, `endTime` null: a match takes about two hours.
- **Called-off matches:** the site has no mark for one, so `cancelled` is always false and `--include-cancelled` changes nothing. A postponed match gets its new day; until it has one, it has no day at all and is left out.
- `--query` searches the title and the hall.
- `complete: false` means something may be missing: `unreadable` counts home matches whose day could not be read, or in the period without a hall or an opponent yet (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/basketligaen` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `basketligaen help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `basketligaen login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `basketligaen check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets: never. Give the user the `ticketUrl`, which the user opens.
- Other matches: handball is `tophaandbold event list`, football at Parken `parken event list`; away matches, other clubs, results and tables are on https://www.basketligaen.dk, which the user opens.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to the league or a club is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to the league or a club is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to the league or a club is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to the league or a club is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
