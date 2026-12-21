---
name: ungdomshuset
description: "Use when the user asks what is on at Ungdomshuset, the user-run youth house on Dortheavej 61 in Copenhagen NV (Nordvest), or wants a punk, hardcore, metal or crust concert, a talk, a folk kitchen (folkekøkken), a workshop or a festival there on a day, a weekend or in a period. Reads the house's own calendar on ungdomshuset.dk: each item with start, room, price, text and ticket link. Read only."
---
<!-- version: 0.73.1 -->

# ungdomshuset

- `bin/ungdomshuset` (`bin/ungdomshuset.exe` on Windows) in this skill's folder is a CLI for https://www.ungdomshuset.dk; below, `ungdomshuset` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `ungdomshuset event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the event type or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the calendar marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Ungdomshuset (Dortheavej 61, Copenhagen NV), the user-run youth house, on a day or period, soonest first: punk, hardcore and metal concerts, talks, folk kitchen, workshops and the house's festivals, each with start, room, price and the event's text; not the weekly meetings and training |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Ungdomshuset** (https://www.ungdomshuset.dk). Name it when you present a row, and give the row's `url`, the item's own page. One run is one request for the front page, whose data holds every upcoming calendar item (often months ahead, and only a handful in a fortnight).

- **Each calendar item is a row**, with its own `id`: a festival over three days is three rows. `category` is the house's own event type (`Koncerter`, `Folkekøkken`, `Oplæg`, `Demonstration`, `Workshop`), null when the item has none.
- `venue` is `Ungdomshuset` and `room` the room the house names (`Salen`, `Dødsmaskinen`, `Caféen`, `Hele huset`). A room the house spells its own way (`Krea`, `Kitchen`, `Overalt`) is still the house. An item held elsewhere (a demonstration: a square, a part of town, a street, or `TBA`) has that place as `venue`, and no `address`.
- `time` is the start in Copenhagen time. The house gives a day with no hour as midnight: such an item has `time: null`. `endTime` is always null: the calendar gives no end.
- **Prices:** `priceText` is the house's own (`60 DKK`, `80DKK (NOTAFLOK)`, `70 / 200 kr (valgfri)`). `priceDKK` is the price when there is one amount; two amounts give null, and the text has them. `free` is true only for a plain `Gratis`. A web address where the price would be (`lanuary.dk/tilmelding`) is a sign-up, not a price: it is the `ticketUrl` and `priceText` is null.
- `ticketUrl` is a ticket seller linked in the item's text (Billetto, Nortic, …) or that sign-up; null otherwise: most concerts are paid at the door.
- `description` is the item's text, the bands one per line, as the page shows it.
- `soldOut` is true, and `cancelled` too, only when the title or the price field says so, however the house marks it (`!!AFLYST!!`, `/// AFLYST ///`, `CANCELLED`, `UDSKUDT`); the status is left out of `title`. Cancelled and postponed items are left out unless you pass `--include-cancelled`.
- The weekly **Husets faste aktiviteter** (the Monday meeting, the booking meeting, strength training, Lab61, the games café, the play group) are not in the calendar and not in the rows: give https://www.ungdomshuset.dk for those.
- `--query` searches the title, the event type and the text.
- `complete: false` means something may be missing: `unreadable` counts items in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the calendar is of upcoming items).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/ungdomshuset` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `ungdomshuset help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `ungdomshuset login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `ungdomshuset check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or signing up: never. Give the user the `ticketUrl` or the `url`.
- The weekly meetings and training ("Husets faste aktiviteter"): not in the calendar; give https://www.ungdomshuset.dk.
- Other concert venues: use `vega event list`, `rust event list`, or a calendar such as `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to Ungdomshuset is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Ungdomshuset is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Ungdomshuset is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Ungdomshuset is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
