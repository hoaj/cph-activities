---
name: salsavida
description: "Use when the user asks for salsa or bachata dancing in Copenhagen or Frederiksberg (a social, a Latin dance night, a drop-in class before a social), or what dance socials are on on a day, a weekend or in the next two weeks. Reads Salsa Vida's guide to Copenhagen on salsavida.com, which lists the regular socials (Salsa Libre at Kedelhallen and The Old Irish Pub, Non Stop Bachata at Johannesgården, Salsa4Water at Urban House, Dios Mio at Kulturstationen Vanløse) and one-off parties: each date with start, end, place, price, the organiser and its link. Read only."
---
<!-- version: 0.74.5 -->

# salsavida

- `bin/salsavida` (`bin/salsavida.exe` on Windows) in this skill's folder is a CLI for https://www.salsavida.com; below, `salsavida` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `salsavida event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--city <kbh>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--query <query>]` words that must all be in the title, the place, the dance, the organiser or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the guide marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Salsa and bachata socials in Copenhagen and Frederiksberg on a day or period in the next two weeks, soonest first, from Salsa Vida's guide: Salsa Libre at Kedelhallen and Havana Nights at The Old Irish Pub, Non Stop Bachata at Johannesgården, Salsa4Water and one-off parties, each date with start, end, place, price, the organiser and its link |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Salsa Vida** (https://www.salsavida.com), a worldwide guide to salsa and bachata events that the organisers or Salsa Vida's editors keep. Name it when you present a row, and give the row's `url` with the organiser's page (`organiserUrl`) beside it. One run is one load of the guide's page, which lists the days from today and the 13 after.

- **A weekly series is listed every week**, also when its organiser is on holiday: Salsa Vida repeats the series' days, and a Christmas Eve or a New Year's Eve can be among them. Say so for an evening around the holidays, and point to `organiserUrl`, where the organiser says what is on. The `description` often says "every Thursday".
- **Times and prices can lag behind the organiser's**: on 2026-12-20 Salsa Vida gave Havana Nights at 19:00 for 60 DKK, while Salsa Libre's own page said the class starts at 20:00 and entry is 80 DKK, 60 DKK under 30. When the start or the price matters, check `organiserUrl`.
- **Each date and each start is a row**: a series on Sundays is one row a Sunday. `id` is Salsa Vida's event id with the date and the start.
- `time` and `endTime` are Copenhagen time; an `endTime` before `time` is after midnight.
- **Only Copenhagen and Frederiksberg**: an event whose postcode is outside Københavns and Frederiksberg Kommune (1000-2450, 2500, 2700, 2720) is left out.
- `dances` is what is danced at the social (`Salsa`, `Bachata`); `format` is Salsa Vida's own, mostly `Class & Social`: a drop-in class first, then the social. The class's start is the row's `time`.
- **Prices:** `priceDKK` is the one price Salsa Vida gives, the lowest when there are several (a party with presale and door prices). `free` is true only when the guide marks the event Free; a price of 0 it does not mark is not known.
- `ticketUrl` is the page the offer points to, mostly the organiser's own; `organiserUrl` is the organiser's.
- `point` is Salsa Vida's own coordinates of the place.
- `--query` searches the title, the place, the dances, the organiser and the text.
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them. `soldOut` is true when the offer says sold out.
- `complete: false` means something may be missing: `unreadable` counts cards in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, the period takes in today (the guide may drop what has begun), or it reaches past the guide's fortnight (from today and 13 days on): the CLI does not load later days.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/salsavida` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `salsavida help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `salsavida login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `salsavida check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Signing up or paying for a social: never. Give the user the `organiserUrl` or the `ticketUrl`, which the user opens.
- Days more than two weeks ahead: the CLI reads only the guide's first fortnight. Give https://www.salsavida.com/guides/denmark/copenhagen/ instead.
- Socials, matinées and workshops at Copenhagen Salsa Academy, a school in Vanløse: use `salsaacademy event list`. Other dance nights (swing, tango, a ball): use `kultunaut event list` or `kulturkbh event list`.
- Dance socials outside Copenhagen and Frederiksberg: `--city` takes no other city yet. Salsa Vida also has guides to Aarhus, Odense and seven more Danish cities, none to Svendborg.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Signing up, submitting or editing an event, or sending anything to Salsa Vida is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Signing up, submitting or editing an event, or sending anything to Salsa Vida is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Signing up, submitting or editing an event, or sending anything to Salsa Vida is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Signing up, submitting or editing an event, or sending anything to Salsa Vida is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
