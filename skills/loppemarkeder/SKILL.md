---
name: loppemarkeder
description: "Use when the user asks for flea markets (loppemarkeder), Christmas markets or other markets in Copenhagen or Frederiksberg on a day, a weekend or in a period. Reads the national calendar Loppemarkeder.dk, kept to Københavns and Frederiksberg Kommune: opening hours, place and address, the site's categories, and links to the market's page and the organiser's own. Read only."
---
<!-- version: 0.74.5 -->

# loppemarkeder

- `bin/loppemarkeder` (`bin/loppemarkeder.exe` on Windows) in this skill's folder is a CLI for https://loppemarkeder.dk; below, `loppemarkeder` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `loppemarkeder event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also markets whose title says they are cancelled (aflyst)<br>`[--include-outside]` also markets outside Copenhagen (Københavns and Frederiksberg Kommune), in all of Denmark: `postcode` says where<br>`[--limit <n>]` most market days to return (default 40) | Flea markets, Christmas markets and other markets in Copenhagen (Københavns and Frederiksberg Kommune), or in all of Denmark with --include-outside, on a day or period from the national calendar Loppemarkeder.dk, soonest first, with opening hours, place and address, the site's categories, and links to the market's page and the organiser's own (often Facebook) |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/loppemarkeder` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `loppemarkeder help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `loppemarkeder login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `loppemarkeder check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a stall, adding a market or contacting an organiser: never. Give the user `url` or `website`.
- Markets outside Københavns and Frederiksberg Kommune (Gentofte, Gladsaxe, Dragør and the rest of Denmark): left out on purpose.
- Prices and sold-out stalls: the calendar does not say. `cancelled` is only what the title says.
- More markets: also `kultunaut event list --genre Loppemarked/Genbrug`, `brugbyen event list --category Marked` and, for Christmas markets, `visitorservice market list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Adding a market, signing up, contacting an organiser or sending anything to Loppemarkeder.dk is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Adding a market, signing up, contacting an organiser or sending anything to Loppemarkeder.dk is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Adding a market, signing up, contacting an organiser or sending anything to Loppemarkeder.dk is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Adding a market, signing up, contacting an organiser or sending anything to Loppemarkeder.dk is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
