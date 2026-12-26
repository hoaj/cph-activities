---
name: yogo
description: "Use when the user asks for a saunagus (a guided sauna session) in Copenhagen with a single ticket, or what is on at Butchers Heat (Margretheholm Havn, Amager), Sidste Mole (Sydhavn), Hitaya Sauna (Sluseholmen), Innercise (Sydhavn, Vanløse), Sauna Yard (Otto Busses Vej), Sauna Club Sydhavn or Analog Sauna (Nordhavn), or in Svendborg (`--city svendborg`) at Ø Sauna, on a day, a weekend or in a period. Reads the public schedule of YOGO, the booking system the studios sell their sessions through: each session with start, end, the ticket price and whether it is sold out. Read only."
---
<!-- version: 0.74.5 -->

# yogo

- `bin/yogo` (`bin/yogo.exe` on Windows) in this skill's folder is a CLI for https://api.yogo.dk, the public API of the YOGO booking apps; below, `yogo` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `yogo event list` | `[--from <from>]` first date a session is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date a session is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also sessions the studio has cancelled<br>`[--city <kbh\|svendborg>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--limit <n>]` most sessions to return (default 40) | Saunagus with a single ticket in Copenhagen on a day or period, soonest first, from the YOGO booking of Butchers Heat (Margretheholm Havn), Sidste Mole (Sydhavn), Hitaya Sauna (Sluseholmen), Innercise (Sydhavn and Vanløse), Sauna Yard (Otto Busses Vej), Sauna Club Sydhavn and Analog Sauna (Nordhavn), or in another city with --city (Svendborg: Ø Sauna at the harbour): each session with start, end, the ticket price and whether it is sold out; not private events or what only members can book |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **YOGO**, the booking of seven sauna studios in Copenhagen and, with `--city svendborg`, of Ø Sauna in Svendborg; name the studio (`venue`) when you present a row, and give its `ticketUrl`, the studio's booking app, where the user books. One run asks YOGO for each studio's schedule in the period, and for its tickets when it has a session there: fourteen requests at most.

| Studio (`venue`) | Where | Sessions |
|---|---|---|
| Butchers Heat | Margretheholm Havn, Vindmøllevej 9, 2300 København S | Classic SaunaGus, three rounds in about an hour in the stationary sauna, now and then in the SaunaTruck beside it, and special gus (New Year's, Heavy Metal Sweat) |
| Sidste Mole | Sydløbsvej 3, 2450 København SV | Sauna Gus of about 75 minutes, Åben sauna (open sauna without a gus master) and Banya |
| Hitaya Sauna | Ved Slusen 21, 2300 København S | SaunaGus of about 75 minutes, Christmas and New Year gus |
| Innercise Sydhavn, Innercise Vanløse | Bådehavnsgade 12, 2450 København SV; Jernbane Allé 45, 3. sal, 2720 Vanløse | Saunagus og isbad of about 75 minutes in a sauna on the roof, now and then extra hot or in English; not its breathing and yoga classes, nor its sauna in Kongens Lyngby |
| Sauna Yard | Otto Busses Vej 7X, 2450 København SV | Calm Gus and Flow Gus, three rounds in 60 minutes; its open sauna (a slot every hour) is left out |
| Sauna Club Sydhavn | Christian Langes Plads 7, 2450 København SV | Saunagus of about 75 minutes, three or four rounds, named by the mood (Calm reset, Relax, Heat Of Love), now and then after a run |
| Analog Sauna | Færgehavnsvej 35, 2150 Nordhavn | Saunagus & koldtvandskar, three rounds in about an hour with cold tubs between them |
| Ø Sauna (`--city svendborg`) | Østre Havnevej 16, 5700 Svendborg | Saunagus of 75 minutes, three rounds with cold tubs between them |

- **Each session is a row**: three gus an evening are three rows. Give the user one line with the starts.
- **Only what anyone can buy a ticket for:** a session is a row only when the studio sells a single ticket for it (a pass for one session, at a price). What only a membership or a punch card books, private events and private teams (`PRIVATE EVENT`, `Privat hold`, or no seats for the public), livestreams, and a Butchers Heat session in a room that is not at Margretheholm (its SaunaTruck or sauna tent popping up elsewhere; the place is not in the schedule) are left out.
- **Prices:** `priceDKK` is the cheapest single ticket valid for the session; `priceText` says `fra 220 kr.` when several tickets are (Butchers Heat's Classic SaunaGus costs 220 kr., its special tickets 235 kr.). A member's clip, a gift card, an opening offer or a ticket no longer valid on the day (Analog Sauna's summer ticket) is not counted as the price. Members and punch cards pay otherwise: say the price is for a single ticket.
- `soldOut` is true when every seat is booked. Butchers Heat lets you turn up and pay at the door when a seat is free, and its app has a waiting list.
- `description` is the studio's own text of the session type, after its subtitle (`TRUCK`, `Stationær sauna`), with what to bring; it often says the session is cancelled below three sign-ups and that tickets are not refunded.
- `cancelled` is true for a session the studio has cancelled; such sessions are left out unless you pass `--include-cancelled`.
- `--query` searches the title and the text (`banya`, `nytår`).
- `complete: false` means something may be missing: `unreadable` counts sessions in the period that could not be read (say so instead of "no more"), the `--limit` cut the list, or the period takes in today (the schedule may drop a session once it has begun).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/yogo` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `yogo help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `yogo login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `yogo check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Booking a session, buying a ticket, a punch card or a membership: never. Give the user the `ticketUrl`; they book in the studio's app.
- Memberships, members' sessions, private events and renting a sauna: the CLI lists only sessions with a single ticket.
- Other saunas: `sjaellandsgadebad event list` (Sjællandsgade Bad) or `rort event list` (Rört).
- Other studios that book through YOGO (yoga, fitness, other saunas): the CLI reads only the ones in the table.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Booking a session, buying a ticket or a membership, or sending anything to YOGO is the user's own, in the studio's app. The CLI never sends `POST /*`; the user does it on the site.
- Booking a session, buying a ticket or a membership, or sending anything to YOGO is the user's own, in the studio's app. The CLI never sends `PUT /*`; the user does it on the site.
- Booking a session, buying a ticket or a membership, or sending anything to YOGO is the user's own, in the studio's app. The CLI never sends `PATCH /*`; the user does it on the site.
- Booking a session, buying a ticket or a membership, or sending anything to YOGO is the user's own, in the studio's app. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
