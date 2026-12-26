---
name: swingshoes
description: Use when the user wants to dance or hear swing in Copenhagen, be it a social dance (lindy hop, balboa, shag, blues, boogie woogie), a swing or jazz concert or jam, a swing party or a single beginner workshop, on a day, a weekend or in a period, or asks what SwingShoes, Happy Feet, Drop Inn or the Tuesday swing at Studenterhuset has on. Reads the calendar on swingshoes.dk, which gathers every swing organiser in Copenhagen and Frederiksberg, each date with start, end, venue, address, price, genres and organiser. Read only.
---
<!-- version: 0.74.5 -->

# swingshoes

- `bin/swingshoes` (`bin/swingshoes.exe` on Windows) in this skill's folder is a CLI for https://swingshoes.dk; below, `swingshoes` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `swingshoes event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the genres, the organiser, the venue or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the calendar marks as cancelled or postponed<br>`[--city <kbh\|svendborg>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--limit <n>]` most events to return (default 40) | Swing dancing in Copenhagen and Frederiksberg, or in another city with --city, on a day or period, soonest first, from SwingShoes' calendar of every organiser: free social dances (lindy hop, balboa, shag, blues, boogie woogie), swing and jazz concerts and jams, parties and single beginner workshops, with start, end, venue, address and price; not weekly courses or what needs a membership |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **SwingShoes** (https://swingshoes.dk/events/). Name it when you present a row, with the row's `organiser` when it is another, and give the row's `url`. One run is one load of the calendar, which reaches about six months ahead.

- **Each date is a row**, also of a weekly series.
- `kind` is `dance` (a social dance, a practice hour or a party: bring your shoes), `music` (a concert or a jam, where there may be room to dance: most at the bar Drop Inn) or `workshop` (a single one, for beginners unless the title says otherwise).
- **For a beginner:** a social dance has no class and needs no partner or sign-up; people ask each other for a song or two. A `workshop` teaches the first steps.
- `genres` are the calendar's own: Lindy hop, Balboa, Shag, Blues, Boogie woogie, Slow bal, Swing, Jazz.
- **Prices:** `priceText` is the calendar's; `free` is true when it says only `Free`. `From 150 DKK` gives `priceDKK` 150, the cheapest ticket: `description` often has the others. A workshop's price is the early bird's while that lasts; its page has both.
- `ticketUrl` is a workshop's page in SwingShoes' shop. A party sells its tickets on the event's own page (`url`).
- `endTime` before `time` is the next morning. It is null when the calendar gives only the start (the concerts).
- `point` is the venue's on the calendar's map, now and then up to two hundred metres off: the `address` is what counts.
- **Left out:** the associations' own meetings; what needs a membership (Hepcats' Sunday Swing at Kulturhuset Indre By, although the calendar says `Free`, and any event whose text asks for one); and events outside the city (Københavns and Frederiksberg Kommune, unless `--city` names another; nearly all of the calendar is there, and it had none in Svendborg on 2026-12-26). Weekly courses are not in the calendar. An event entered twice, or by its organiser and by SwingShoes under two titles, is one row.
- `soldOut` is true only when the title says so. Cancelled events are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- `--query` searches the title, the genres, the organiser, the venue and the text.
- `complete: false` means something may be missing: `unreadable` counts events in the period (or with no readable date) that could not be read or have no address with a postcode (say so instead of "no more"), the `--limit` cut the list, or the period takes in today or earlier (the calendar is of upcoming events).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/swingshoes` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `swingshoes help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `swingshoes login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `swingshoes check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets, signing up for a workshop or a course, or marking that you are going: never. Give the user the `ticketUrl` or the `url`.
- Weekly courses and memberships: the user finds them on https://swingshoes.dk.
- Salsa, bachata and other dances: use `salsavida event list` or `salsaacademy event list`. Concerts beyond the swing scene: use `kultunaut event list` or `billetto event search`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to SwingShoes is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to SwingShoes is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to SwingShoes is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to SwingShoes is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
