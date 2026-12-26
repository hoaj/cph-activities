---
name: quizforliv
description: "Use when the user asks for a pub quiz in Copenhagen, a football quiz (fodboldquiz, DM i Fodboldquiz), a sports or cycling quiz or a general knowledge quiz (almen viden) in a bar, or for a Quiz For Liv quiz at Pub & Sport (Vester Voldgade) or ØB-Ølbar (Østerbrogade), or for one in Svendborg (`--city svendborg`: Børsen, Guldsalen), on a day, a weekend or in a period. Reads the organiser's own list on quizforliv.dk: each quiz with start, end, bar, the price of a team ticket and the page that sells it. Read only."
---
<!-- version: 0.74.5 -->

# quizforliv

- `bin/quizforliv` (`bin/quizforliv.exe` on Windows) in this skill's folder is a CLI for https://quizforliv.dk; below, `quizforliv` means that path. Every command prints exactly one JSON document on stdout; progress goes to stderr.
- Write commands (marked in the table) print a dry run without `--confirm`. Show the user the dry run and get an explicit yes before rerunning with `--confirm`.
- A Task that spans several logins or sites is never one command: chain commands from each CLI skill.
- Session, network and input failures are handled here. Only Drift, bugs (a bot block that keeps happening is one), and missing Tasks go to the `hvaskerder-feedback` skill.

## Commands

<!-- commands:start -->
| Command | Flags | Does |
|---|---|---|
| `quizforliv event list` | `[--from <from>]` first date a quiz is on, YYYY-MM-DD (default: today)<br>`[--to <to>]` last date a quiz is on, YYYY-MM-DD (default: the same as --from)<br>`[--query <query>]` words that must all be in the title, the subject or the bar's name (any case, accents ignored)<br>`[--include-cancelled]` also quizzes the list marks as cancelled or postponed<br>`[--city <kbh\|svendborg>]` the city, by its word in <city>.hvaskerder.dk (default kbh: Københavns and Frederiksberg Kommune)<br>`[--limit <n>]` most quizzes to return (default 40) | Quiz For Liv's pub quizzes in Copenhagen bars (Pub & Sport by Rådhuspladsen, ØB-Ølbar on Østerbro), or in another city with --city, on a day or period, soonest first: football, sport, cycling and general knowledge, with start, end, bar, the price of a team ticket and the page that sells it; not its quizzes in other towns |
<!-- commands:end -->

Built-ins: `help` (commands, flags, exit codes as JSON; `<command> --help` prints one command's flags), `check [--op <name>] [--writes]`, `doctor`, `version`, and `login` when the site needs one. Global flags: `--account <id>`, `--confirm`.

Run the command the user's question needs. There is no setup step; recover only on failure.

## Reading the rows

Source: **Quiz For Liv** (https://quizforliv.dk), an organiser of quizzes in bars that also raises money for charity. Name it when you present a row, and give the row's `ticketUrl` when it has one, else its `url`. One run is one load of its list, which reaches about a month ahead; there are two or three quizzes a month in Copenhagen, and one or two in Svendborg.

- **Open to all:** a pub quiz needs no membership. The site's daily online quiz does (a monthly subscription); it is no event and is not in the rows.
- **Prices are mostly per team:** `200 kr. pr. holdbillet` is one ticket for the whole team, so `priceDKK` is null and `free` false; give `priceText` as it stands, never as a price per person. `priceDKK` is set only when each person pays (`50 kr. pr. person`).
- `description` is the most a team can be (`Maks. 4 pr. hold`). The list has no other text.
- `category` is the list's own: `FODBOLD`, `SPORT`, `ALMEN VIDEN` or `ANDRE` (other: the title says what, such as a cycling quiz). `DM i Fodboldquiz` in a title is a series of football quizzes in several towns with a shared ranking.
- `venue` is the bar. `address` is known for Pub & Sport and ØB-Ølbar in Copenhagen and for Børsen and Guldsalen in Svendborg, and null for a new bar: the list gives no addresses.
- **Other towns** (Odense, Aarhus) are left out: only København and Frederiksberg are in the rows, or with `--city svendborg` only Svendborg and its towns.
- `url` is the quiz's ticket page, else its Facebook event, else the list. `ticketUrl` is null when a team signs up by e-mail.
- `soldOut` is true, and `cancelled` too, only when the list says so. The number of tickets left stands on the ticket page alone, so null is unknown: say that the user should check there. Cancelled and postponed quizzes are left out unless you pass `--include-cancelled`.
- `--query` searches the title, the category and the bar's name.
- `complete: false` means something may be missing: `unreadable` counts quizzes in the period (or with no readable date) that could not be read (say so instead of "no more"), the `--limit` cut the list, the period takes in today or earlier (the list is of upcoming quizzes), the page held a quiz outside its months, or the list held no quiz in any town.

## When it fails

A failure is `{"error": {"kind", "message", "next", ...}}` with a fixed exit code. Do what `next` says:

| Exit / case | kind | Do |
|---|---|---|
| `bin/quizforliv` missing | | Run `bash <this skill's folder>/install.sh` once (Git Bash on Windows), then retry |
| 1 | bug | Tell the user and offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 2 | input | Fix the flags (see `quizforliv help`) |
| 2, error lists accounts | input | Ask the user which account, then pass `--account <id>` on this and later calls |
| 3 | drift | Stop. Offer to file it with `hvaskerder-feedback`, passing the envelope. File only on a yes |
| 4 | session | Run `quizforliv login`; the user signs in in the Chrome window; rerun the command (only skills with `login` exit 4) |
| 5 | network | Tell the user the site isn't responding, and stop |
| 5, error has `blocked` | network | Tell the user the site refused the request as automated traffic, and stop; do not retry to find out. Ask the user whether it happens every time; if so, offer a bug report with `hvaskerder-feedback` (the site blocks the CLI). File only on a yes |
| 5, `blocked` is `sign-in-wall` | network | Tell the user the site showed its sign-in page instead, as it does to busy signed-out visitors, and stop; do not retry now or work around it. Try again in a few hours; offer a bug report only if it still happens after a day |
| The CLI can't do what the user asked | | Offer a feature request with `hvaskerder-feedback` |
| The user asks whether it works, or a failure looks odd | | Run `quizforliv check` and report what it prints |

On Drift the site has changed away from what the CLI understands. Stop the task there. Answer only from what the CLI returns: never work around Drift with `curl`, raw API calls or the browser, because that answer would rest on a response nobody has checked.

## When NOT to use

- Buying a ticket or signing up a team: never. Give the user the `ticketUrl` or the `url`.
- The daily online quiz, the rankings, the winners and the membership: the CLI reads only the pub quizzes.
- Quizzes in Odense and Aarhus: give https://quizforliv.dk/pubquizzer/.
- Other pub quizzes: use `rallys event list`, `jernbanecafeen event list`, `absalon event list` or `kultunaut event list`.
- Anything the Commands table does not list: offer a feature request instead of improvising, except what the lines at the end of this list name, which the user always does on the site.
- Bulk scraping or automated polling of the site.
<!-- never:start -->
- Buying tickets, signing up a team or sending anything to Quiz For Liv is the user's own, on the site. The CLI never sends `POST /*`; the user does it on the site.
- Buying tickets, signing up a team or sending anything to Quiz For Liv is the user's own, on the site. The CLI never sends `PUT /*`; the user does it on the site.
- Buying tickets, signing up a team or sending anything to Quiz For Liv is the user's own, on the site. The CLI never sends `PATCH /*`; the user does it on the site.
- Buying tickets, signing up a team or sending anything to Quiz For Liv is the user's own, on the site. The CLI never sends `DELETE /*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-admin*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/wp-login.php*`; the user does it on the site.
- The site's WordPress sign-in and admin are not for this CLI. The CLI never sends `/xmlrpc.php*`; the user does it on the site.
<!-- never:end -->
