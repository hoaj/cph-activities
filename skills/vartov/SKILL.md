---
name: vartov
description: "Use when the user asks for a talk (foredrag), a debate or conversation salon, a singing evening (sangaften, fællessang), folk dance, a reading or a concert at Vartov, Grundtvigsk Forum's house by Rådhuspladsen (Farvergade 27, Copenhagen K), or what is on there on a day, a weekend or in a period. Reads the house's own calendar on grundtvigskforum.dk: each event with start, end, room, price, ticket link and text. Read only."
---
<!-- version: 0.71.1 -->

# vartov

- `bin/vartov` (`bin/vartov.exe` on Windows) in this skill's folder is a CLI for https://grundtvigskforum.dk; below, `vartov` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `vartov event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the house marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | What is on at Vartov, Grundtvigsk Forum's house (Farvergade 27, Copenhagen K, by Rådhuspladsen), on a day or period, soonest first: talks, debates and conversation salons, singing evenings, folk dance, readings and concerts, each with start, end, room, price, ticket link and the event's text; not members' meetings or lecture series sold as one ticket |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Vartov – Grundtvigsk Forum** (https://grundtvigskforum.dk). Name it when you present a row, and give the row's `url`. One run is one request for the calendar and one for the page of each event in the period, and the site takes some seconds a page, so ask only for the days the user means. The calendar reaches about nine months ahead.

- **Each event is a row**: two events on one day are two rows, and the monthly ones (folk dance, `Grundtvig for begyndere`) are a row per date.
- **The year** is worked out, since the site writes only `13/1`: each is the next such day.
- `venue` is the room (`Store Sal – Vartov`) and `address` has the entrance (`Farvergade 27, opgang H, 1. sal`; the site writes 27H).
- **Prices:** `priceDKK` is the price of one who is neither a member nor a student; `priceText` is the page's own, with the reduced price. `free` is true only for what is free to all. Free for some (`Gratis for unge under 25 år`) is `free: null`: say what the text says. All three are null when the page names no price.
- `ticketUrl` is the forum's own shop, or the co-organiser's; null when the page links to no ticket. Some free events ask for a sign-up by mail, which the text says.
- `description` is the page's whole text. It says who an event is for: a course for teachers (`Lærerkursus`), talks for parents on leave with a baby (Barselsakademiet, open to all).
- **Left out:** members' meetings (`Generalforsamling`) and events only for members, lecture series sold as one ticket for all evenings (`Mands Minde`, a `Partoutbillet`) or running over more than three days, and places outside Københavns and Frederiksberg Kommune. An event over two or three days is one row, on its first day.
- `soldOut` is true, and `cancelled` too, only when the title, the ticket button or a line of the text says so. Cancelled and postponed events are left out unless you pass `--include-cancelled`.
- `--query` searches the title and the text.
- `complete: false` means something may be missing: `unreadable` counts events in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, the calendar was empty or the period held more than 40 events, or the period takes in today or earlier (the calendar is of coming events).

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/vartov` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `vartov help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `vartov login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `vartov check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or signing up: never. Give the user the `ticketUrl` or the `url`.
- The forum's events in the rest of the country (`Udenfor Vartov`), its shop, podcasts, membership or hiring a room.
- Talks and singing elsewhere in Copenhagen: use `kulturkbh event list`, `kultunaut event list` or `absalon event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up, ordering or sending anything to Grundtvigsk Forum is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up, ordering or sending anything to Grundtvigsk Forum is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up, ordering or sending anything to Grundtvigsk Forum is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up, ordering or sending anything to Grundtvigsk Forum is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
<!-- never:end -->
