---
name: nordhus
description: "Use when the user asks what is on at Nordhus (Århusgade 124A, Nordhavn), the culture house with a bar and long-table dinners, or for a jazz concert, a talk, folk dance, a creative workshop or a dinner with a theme in Nordhavn or Østerbro on a day, a weekend or in a period. Reads the house's own programme on nordhus.dk: concerts (Vinterjazz, NÆKST), talks (FOF, Aarhus Universitet's livestreams), Folkedans med Nordisk Dans, sashiko and linocut workshops, walks and theme dinners, with start, price, sold out, the evening's programme, the text and the ticket link. Read only."
---
<!-- version: 0.73.3 -->

# nordhus

- `bin/nordhus` (`bin/nordhus.exe` on Windows) in this skill's folder is a CLI for https://nordhus.dk; below, `nordhus` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `cph-activities-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `nordhus event list` | `[--from <from>]` first date an event is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date an event is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the category or the text (any case, accents ignored)<br>`[--include-cancelled]` also events the house marks as cancelled or postponed<br>`[--limit <n>]` most events to return (default 40) | Events at Nordhus, the culture house with a bar and long-table dinners at Århusgade 124A in Nordhavn, on a day or period, soonest first: jazz and other concerts, talks, folk dance, creative workshops, walks and dinners with a theme, with start, price, the evening's programme, the text and the ticket link |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Nordhus** (https://nordhus.dk). Name it when you present a row, and give the row's `ticketUrl` when it has one, else its `url`. One run reads the house's events list (one page of nine events per request, soonest first, only as far as the period goes) and then the own page of each event it returns.

- Every event is at Nordhus, Århusgade 124A, 2150 Nordhavn (Københavns Kommune), so `venue` and `address` are always the house's. A walk (`GÅ København SAMMEN`) starts and ends there.
- `categories` are the house's own words: `KONCERT`, `TALK`, `KREATIV` (workshops), `MUSIK & FÆLLESSKAB` (folk dance), `MAD & DRIKKE` (theme dinners); some events have none.
- `time` is when the event starts (the concert, the talk), as the page's tag shows it. Many evenings begin with the long-table dinner at 18:00, which is bought on its own: `description` holds the evening's programme. The site gives no end, so `endTime` is null.
- Each showing is a post of its own on the site, with its own `id` (the post's): a workshop held on three dates, each with its own ticket, is three rows.
- **Prices:** `priceDKK` is the ticket's (`175 DKK`). `free` is true for `GRATIS`: free for all, often with a free ticket to fetch (`HENT GRATIS BILLET`). A price on a condition stays in `priceText` with `free` null. The dinner beside an event is never its price.
- `ticketUrl` is the event's first ticket button on its page: Nordhus's own shop at nordhus.billetten.dk, or FOF's page for a FOF talk. The button for the long-table dinner beside an event is passed over; null when the page has no button for the event itself (a free walk).
- `soldOut` is true when the title, a tag or the ticket button says `UDSOLGT`.
- **Left out:** the long-table dinner the house serves Tuesday to Thursday, which the list shows with no date (a standing offer, not an event on a day), and any evening only for members (the house has had none so far; a member's discount on a ticket is not that), and the evenings of a course sold as a whole (the knitting workshop: one price for three evenings), since no one can come to one of them alone.
- `--query` searches the title, the categories and the text.
- **Cancelled and postponed events** are left out unless you pass `--include-cancelled`; then `cancelled` is true on them.
- `complete: false` means something may be missing: `unreadable` counts events in the period (or with a date that could not be read) that could not be read (say so instead of "no more"), the `--limit` cut the list (`total` counts the rest), the list did not end within ten pages, or the period takes in today or earlier (the list is of upcoming events, and may drop tonight's once it has begun).
- The house is quiet between Christmas and mid-January: an empty answer then is right.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/nordhus` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `nordhus help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `cph-activities-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `nordhus login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `cph-activities-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `cph-activities-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `nordhus check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying tickets or booking the long-table dinner: never. Give the user the `ticketUrl` (nordhus.billetten.dk or fof.dk), which the user opens; never fetch it.
- Booking a meeting or a party at Nordhus, its lunch, or its apartments: not in this CLI; the user does it on the site.
- Other venues: use `kultunaut event list` for Østerbro and the rest of the city, and the venues' own skills for concerts elsewhere (`vega event list`, `rust event list`).
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up or sending anything to Nordhus is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Nordhus is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Nordhus is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Nordhus is the user's own, on the site. The CLI never sends `POST /wp-json/*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Nordhus is the user's own, on the site. The CLI never sends `POST /wp-comments-post.php*`; the user does it on the site.
- Buying tickets, signing up or sending anything to Nordhus is the user's own, on the site. The CLI never sends `/wp-admin/admin-post.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin/post.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
