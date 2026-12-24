---
name: kbhbadeklub
description: "Use when the user asks for a saunagus (aufguss, a guided sauna session) by the harbour, a sauna evening at Fisketorvet, or Københavns Badeklub, the sauna and winter-bathing club with floating saunas at Havnebadet Fisketorvet and Islands Brygge, Copenhagen; or what guest gus sessions are on there on a day or in a period. Reads the club's own activity list on kbhbadeklub.dk: each Guest gus that non-members can book, with start, end, price and whether it is full. Read only."
---
<!-- version: 0.74.3 -->

# kbhbadeklub

- `bin/kbhbadeklub` (`bin/kbhbadeklub.exe` on Windows) in this skill's folder is a CLI for https://kbhbadeklub.dk; below, `kbhbadeklub` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `kbhbadeklub event list` | `[--from <from>]` first date a session is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date a session is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the sauna's name (any case, accents ignored)<br>`[--include-cancelled]` also sessions the club marks as cancelled<br>`[--limit <n>]` most sessions to return (default 40) | Saunagus sessions that guests can book at Københavns Badeklub's floating sauna at Fisketorvet (Kalvebod Brygge, Copenhagen V) on a day or period, soonest first: the Guest gus led by a gusmaster, usually Tuesday and Sunday evenings, 130 kr. a person, 18+, each session with start, end, price and whether it is full; not the members' gus, nor the two-hour guest sauna slots |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Københavns Badeklub** (https://kbhbadeklub.dk), a club on the Sportyfriends platform. Name it when you present a row, and give the row's `url`. One run is usually one request for the period asked.

- **Only the Guest gus**: a gus led by a gusmaster that anyone can book, about an hour, for at most 11-12 people, 18 or older, as the club's text says. Usually Tuesday evenings (19:00 and 20:30) and Sunday evenings (19:30). Each session is a row: two on one evening are two rows.
- **Left out on purpose**, as hvaskerder lists only what is free or paid per time:
  - the members' gus (`Member gus`, `Nytårsgus` and any other the list marks `membersOnly` or names a member gus): they need a membership, which is only open to existing members for now;
  - the **guest sauna** (`Guest sauna`): a two-hour slot in the shared sauna, 130 kr., Tuesday 9-17 and Sunday 13-19. It is a sauna booking, not an event. When the user asks for plain sauna time, give https://kbhbadeklub.dk/da/activities.
- **Price:** `priceDKK` is per person for the session (130 kr. so far); bookings are not refunded. `free` is true only for a gus that costs nothing.
- **Where:** the list names no sauna. A row is placed at the club's floating sauna at Havnebadet Fisketorvet (Kalvebod Brygge 55, 1560 København V), the one the municipality (SvømKBH) names as open to the public through the club. When the list names the place, or the title names Fisketorvet or Islands Brygge (Badezone Halfdansgade), the row follows it.
- `soldOut` is true when the session is full (the site says "Fuldt booket"); in winter the gus is often full days ahead. `cancelled` is true only when the title says so, and such rows are left out unless you pass `--include-cancelled`.
- `ticketUrl` and `url` are the session's page on the club's site, where the user books and pays. `description` is null: the list has no text.
- `complete: false` means something may be missing: `unreadable` counts sessions in the period that could not be read (say so instead of "no more"), the `--limit` cut the list, paging stopped, or the period takes in today.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/kbhbadeklub` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `kbhbadeklub help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `kbhbadeklub login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `kbhbadeklub check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking or paying for a gus, or a membership: never. Give the user the row's `url`.
- The members' gus or the guest sauna slots: the CLI leaves them out (above).
- Other saunas: use `sjaellandsgadebad event list` for Sjællandsgade Bad's gus, or `rort event list` for Rört's sauna rituals.
- Anyone else's account on https://kbhbadeklub.dk.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a gus, buying a membership or sending anything to Københavns Badeklub is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Booking a gus, buying a membership or sending anything to Københavns Badeklub is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a gus, buying a membership or sending anything to Københavns Badeklub is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a gus, buying a membership or sending anything to Københavns Badeklub is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
