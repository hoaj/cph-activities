---
name: sydhavnensvinbar
description: "Use when the user asks what is on at Sydhavnens Vinbar, the wine bar on Borgbjergsvej in Sydhavnen (Copenhagen), or at its Minibaren or Cellar4, on a day or in a period: wine quizzes, champagne and wine tastings with fixed seatings, the knitting club. Reads the events its shop on sydhavnensvinbar.dk sells seats for: start, price, sold out or not, place, text and the page that sells the seat. Read only."
---
<!-- version: 0.72.2 -->

# sydhavnensvinbar

- `bin/sydhavnensvinbar` (`bin/sydhavnensvinbar.exe` on Windows) in this skill's folder is a CLI for https://sydhavnensvinbar.dk; below, `sydhavnensvinbar` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `sydhavnensvinbar event list` | `[--from <from>]` first date, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date, YYYY-MM-DD (default: the same as --from)<br>`[--include-cancelled]` also events marked as cancelled («aflyst»)<br>`[--limit <n>]` most events to return (default 40) | Upcoming events of Sydhavnens Vinbar (wine bar, Borgbjergsvej 52, Sydhavnen) and its Minibaren and Cellar4, from its shop's events collection, on a day or period, soonest first: wine quizzes, wine and champagne tastings with fixed seatings, the knitting club, with start, price per person, whether it is sold out, place, text and the page that sells the seat |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/sydhavnensvinbar` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `sydhavnensvinbar help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `sydhavnensvinbar login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `sydhavnensvinbar check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying a seat, a gift card or wine: never. Give the user `ticketUrl`, the event's page with the right date chosen.
- A private tasting, a table or the party room: those have no fixed day. Send the user to https://sydhavnensvinbar.dk.
- The shop's wines and gift cards: not covered.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying a seat, a gift card or wine, or sending anything to Sydhavnens Vinbar, is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying a seat, a gift card or wine, or sending anything to Sydhavnens Vinbar, is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying a seat, a gift card or wine, or sending anything to Sydhavnens Vinbar, is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying a seat, a gift card or wine, or sending anything to Sydhavnens Vinbar, is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The shop's robots.txt disallows this part of the site. The CLI never sends `/cart*`; the user does it on the site.
- The shop's robots.txt disallows this part of the site. The CLI never sends `/checkout*`; the user does it on the site.
- The shop's robots.txt disallows this part of the site. The CLI never sends `/account*`; the user does it on the site.
- The shop's robots.txt disallows this part of the site. The CLI never sends `/orders*`; the user does it on the site.
<!-- never:end -->
