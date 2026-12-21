---
name: knockknock
description: "Use when the user asks for stand-up comedy at Knock Knock Comedy Club (Vimmelskaftet 41 on Strøget, Copenhagen K), its open mics, Mandags Grin, English Knock Knock Mic, Knock Knock Night or Late Night Comedy, or what is on there on a day, a weekend or in a period. Reads the club's own programme on knockknockcomedyclub.com: each show with start, end, ticket price, sold out and the page to buy tickets on. Read only."
---
<!-- version: 0.71.1 -->

# knockknock

- `bin/knockknock` (`bin/knockknock.exe` on Windows) in this skill's folder is a CLI for https://www.knockknockcomedyclub.com; below, `knockknock` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `knockknock event list` | `[--from <from>]` first date a show is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date a show is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also shows the club marks as cancelled<br>`[--limit <n>]` most shows to return (default 40) | What is on at Knock Knock Comedy Club (Vimmelskaftet 41, Strøget, Copenhagen K) on a day or period, soonest first: its stand-up comedy shows in Danish and English (open mics, Mandags Grin, Knock Knock Night, Late Night Comedy, test shows), each show with start, end, ticket price, sold out and the page to buy tickets on |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Knock Knock Comedy Club** (https://www.knockknockcomedyclub.com). Name it when you present a row, and give the row's `url`. One run is one request for the club's front page, whose Wix Events widgets hold the coming shows, about three to four weeks ahead.

- **Each show is a row**, with its own `id`: two shows on one evening (an early test show and Late Night Comedy) are two rows. `endTime` may be after midnight (`00:05`) for a late show.
- **Prices:** `priceDKK` is the ticket price as the club's own list gives it, with Wix's service fee in it (`35,88 kr. inkl. gebyr` for a 35 kr. ticket); the event page shows the ticket price and the fee apart. Two ticket prices give no `priceDKK`: `priceText` has both. A free sign-up is `free: null` with `Gratis med tilmelding`; `free` is true only for tickets that cost nothing.
- `ticketUrl` is the event page, where tickets are bought, while they are on sale; null when sold out or closed.
- `soldOut` is true when the club's site marks the show `UDSOLGT`. Cancelled shows are left out unless you pass `--include-cancelled`.
- Shows in English say so in the title (`English Knock Knock Mic`); the others are in Danish.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: the period takes in today or earlier (the list is of coming shows), it reaches the last day the list holds (the list may stop there), `unreadable` counts shows in the period that could not be read (say so instead of "no more"), or the `--limit` cut the list.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/knockknock` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `knockknock help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `knockknock login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `knockknock check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets, booking a table, a company event or a bachelor party: never. Give the user the `ticketUrl` or the `url`.
- Comedy at other venues: use `citizen event list`, `bartof event list`, `icc event list`, `billetto event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to Knock Knock Comedy Club is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Knock Knock Comedy Club is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Knock Knock Comedy Club is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Knock Knock Comedy Club is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
