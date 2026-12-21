---
name: dgibyen
description: "Use when the user asks for a saunagus (sauna ritual with a gusmester) at DGI Byen, in Saunahuset of Vandkulturhuset (Tietgensgade 65, Copenhagen V by the Central Station), or what saunagus is on there on a day, a weekend or in a period: the regular 40, 60 and 80 minute classes and the themed saunagus events such as the New Year ones. Reads DGI Byen's own booking list on Halbooking: each class with start, end, gusmester, drop-in price and whether it is full. Read only."
---
<!-- version: 0.74.1 -->

# dgibyen

- `bin/dgibyen` (`bin/dgibyen.exe` on Windows) in this skill's folder is a CLI for https://dgi-byen.halbooking.dk; below, `dgibyen` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `dgibyen event list` | `[--from <from>]` first date a saunagus is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date a saunagus is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the place or the gusmester's name (any case, accents ignored)<br>`[--include-cancelled]` also holds the list marks as cancelled<br>`[--limit <n>]` most events to return (default 40) | Saunagus at DGI Byen's Saunahuset in Vandkulturhuset (Tietgensgade 65, Copenhagen V) on a day or period, soonest first: the regular 40, 60 and 80 minute classes and the themed saunagus events, each with start, end, gusmester, drop-in price and whether it is full; booking is on the site |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **DGI Byen** (https://www.dgibyen.dk/da/vandkulturhuset/saunagus), read from its booking list on Halbooking (https://dgi-byen.halbooking.dk). Name it when you present a row, and give the row's `url`. One run is one request for the list of every saunagus, and a second for its next page only when the period reaches past the first (48 classes, two to four weeks).

- **Each class is a row**: two classes on one afternoon are two rows, each with its own `id` (the booking system's). Give the user one line with the starts.
- **Prices:** `priceDKK` is the drop-in price, which includes entry to Vandkulturhuset: 150, 200 or 250 kr. for 40, 60 or 80 minutes, and the price of an event as the list shows it (the New Year saunagus is 279 kr.). The list shows a price only while there are places left, so a full regular class gets the price of its length from DGI Byen's page, and a full event has none (`priceDKK` null). No membership is needed; members pay 50 kr. less. A wristband for Vandkulturhuset (50 kr., to buy or to rent and get back) comes on top for one who has none. `free` is never true. The age limit is 16.
- `soldOut` is true when the class is full (`Optaget`); the site may still take names on its waiting list. Booking needs a free account on the site, not a membership.
- `description` is the room and the gusmester. The class's page (`url`) has the full text.
- **Only for members:** a class the list marks as only for members is left out, as hvaskerder shows nothing that needs a membership or subscription. None does today.
- Cancelled classes (`Aflyst` in the list) are left out unless you pass `--include-cancelled`.
- `--query` searches the title, the room and the gusmester.
- `complete: false` means something may be missing: `unreadable` counts classes in the period that could not be read (say so instead of "no more"), the `--limit` cut the list, the period reaches past the list's second page, or the period takes in today or earlier (the list drops a class once it is over).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/dgibyen` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `dgibyen help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `dgibyen login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `dgibyen check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking, the waiting list or signing in: never. Give the user the row's `url`.
- DGI Byen's swimming, fitness classes, padel, bowling or the hotel: the CLI reads only the saunagus.
- Private saunagus for a group, or plain entry to the sauna without a gus: on https://www.dgibyen.dk.
- Saunagus elsewhere: use `sjaellandsgadebad event list`, or `migogkbh` for other places.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a saunagus, joining a waiting list, signing in or creating an account is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking a saunagus, joining a waiting list, signing in or creating an account is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a saunagus, joining a waiting list, signing in or creating an account is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a saunagus, joining a waiting list, signing in or creating an account is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- Halbooking's robots.txt disallows it. The CLI never sends `/newlook/proc_side.asp*`; the user does it on the site.
- Halbooking's robots.txt disallows it, and it is a booking's receipt. The CLI never sends `/newlook/proc_kvittering.asp*`; the user does it on the site.
<!-- never:end -->
