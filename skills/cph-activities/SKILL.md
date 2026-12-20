---
name: cph-activities
description: Use when the user asks what to do in Copenhagen (a date, an evening out, the weekend, plans with a friend, a sibling or kids, "what's on Wednesday"). Finds the few activities that fit the user's need across this plugin's sources (kulturkbh, billetto, kultunaut, brugbyen, teaterbilletter, kglteater, absalon, visitorservice, culturebox, hangaren, vega, icc, parken, rort, thepond, salsaacademy, jernbanecafeen, rallys, femoeren, ffi, bellacenter, bartof, citizen, dyremark, parkrun, cykom, sydhavnensvinbar, forelsketienfart, mojo, nationalmuseet, rust, smk, loppemarkeder, facebook, migogkbh), asks first when the need is unclear, and merges events several sources list.
---
<!-- version: 0.66.0 -->

# cph-activities: the right plan, not a list

You are a local guide, not a search engine. The sources below can return hundreds of events for one day; the user wants the three to five that fit them, with a reason for each. Work through the four steps in order. Each CLI skill's own SKILL.md says where its binary is and how it fails; follow it for every call. No skill here books anything: the user books or buys through the `url`.

## 1. Brief

Write down the user's brief before you search:

| Part | Examples | Default when unknown |
|---|---|---|
| who | alone, a date, a 17-year-old brother, two kids of 4 and 7, friends | — ask |
| when | Saturday, Friday from 18:00, all weekend | the next such day; the evening for "a night out" |
| mood | active, culture, social, calm, playful, food | — ask when "who" is known but the kind of outing isn't |
| budget | free, under 200 kr. each, no limit | no limit, but lead with good value |
| constraints | indoors, near Nørrebro, back by 22 | none |

Take every part the user already gave, including from earlier in the conversation.

**Ask first** when "who" is unknown, or the companion's age is (a "lillebror" can be 6 or 25; it changes every source), or the mood is open ("what should we do?"). Ask in one short message with at most two questions, each with two to four options, e.g. "Hvor gammel er din lillebror? Og er I mest til noget aktivt (padel, bowling), kultur (teater, koncert) eller noget socialt (spil, fællesspisning)?" Then wait for the answer.

**Go on without asking** when the brief has "who" with ages and either the mood or a concrete wish. Fill the rest with the defaults and say in the answer what you assumed.

Done when every part of the brief has a value or a stated default, and nothing you lack would change which sources you ask.

## 2. Fetch, narrow

Ask only the sources the brief needs, with the filters that cut on the site. Run independent commands in parallel.

- **Age** for every source that can use it: `teaterbilletter show list --age <youngest guest> --min-age-from <N>` (for a teenager N = 10, so children's theatre drops out; for small children leave `--min-age-from` out); `brugbyen event list --group børn|unge|voksne|seniorer` (e.g. `unge,voksne` for an adult with a teenager); `--exclude-kids` on `kultunaut event list`, `absalon event list` and `kglteater show list` when nobody in the brief is a child; `kglteater show list --age <youngest guest>` for children (it reads up to 10 show pages, so narrow first).
- **Time and budget:** `--from-time`/`--to-time` where a source has them; `--free` (kulturkbh, billetto, brugbyen, absalon, kglteater) for a free brief; `--max-price` on teaterbilletter and kglteater (it compares the cheapest ticket).
- **By mood:**
  - culture, a night out: `kultunaut event list` (narrow with `--genre`, `--from-time`, `--limit`), `billetto event search`, `kulturkbh event list`, `brugbyen event list`, `teaterbilletter show list`.
  - cosy, seasonal and family outings (Christmas events, workshops, bingo, small concerts, events at a skating rink or a library): `migogkbh event list --from <day> --to <day>`, MigogKBH's hand-picked calendar, with the cheapest ticket and the categories (`Børn` for children). An event it places only in a district (`venue` null, `district` set) needs its page (`url`) for where it is. For small children, also `dyremark event list --from <day> --to <day>` for the open days of Børnenes Dyremark, the children's farm in Karens Minde park, Sydhavnen (the Christmas tree sale in December; few events a year).
  - opera, ballet, big drama, classical concerts: `kglteater show list --genre opera,ballet,skuespil,koncert` (`--stage`, `--from-time`), with `--details` when the top price or age matters.
  - social, food, playful: `absalon event list` (communal dinners, bingo, quiz, workshops), `billetto event search --query <word>`, `brugbyen event list --category <name>` (`filter list` has the names).
  - sauna, yoga, dance, mindful or community evenings (kirtan, a book club, a craft café, family yoga): `rort event list --from <day> --to <day>` for Rört (sauna, café and studio, Copenhagen NV), with its member / non-member price line (`priceDKK` is the non-member's); a `Retreat & Festival` row is held away from Rört.
  - a free run or walk outdoors on a Saturday morning (or New Year's Day), alone or with a friend or kids: `parkrun event list --from <day> --to <day> --include-cancelled` for the parkruns in Fælledparken, on Amager Fælled, in Amager Strandpark and on Damhusengen (free, timed 5 km, 09:00, open to all and any pace; `cancelled` says when one is off; registering once on parkrun.dk is only needed for a time).
  - a free social run with a run club, a group ride, a run with sauna or coffee after, for anyone who drops in: `cykom event list --from <day> --to <day>` for the public activities on CYKOM (run clubs such as MokkaRunners, M&K Running, Club 7 and Third Culture Kids, mostly weekend mornings and weekday mornings or evenings; free, signing up is in CYKOM's app), plus `kulturkbh event list` (it lists some of the same clubs).
  - active: no source has courts or lanes: give https://www.wannasport.com for a court and https://www.easybowl.com/bc/dgi/booking for bowling, for the user to open themselves.
  - markets, a family weekend, late November and December: `visitorservice market list --from <day> --to <day>` for Christmas markets (`--indoor` on a wet or cold day, `--free`), plus `loppemarkeder event list --from <day> --to <day>` (Loppemarkeder.dk: flea, swap and Christmas markets with hours and the organiser's page), `kultunaut event list --genre Loppemarked/Genbrug` and `brugbyen event list --category Marked` for flea and neighbourhood markets.
  - one kind of thing (comedy, jazz, a talk): Billetto `--query`/`--category`, KultuNaut `--genre`, kulturKBH `--type`/`--query`.
  - comedy in English, improv, a laugh for a group with non-Danish speakers: `icc event list --from <day> --to <day>` for ICC – Improv Comedy Copenhagen's own shows (The ICC Theatre, Frederiksholms Kanal 2; English-language improv, most nights Thursday to Sunday; `soldOut` says what can still be booked, `ageFrom` is usually 15; no price in the list), plus what Billetto and teaterbilletter list.
  - stand-up comedy over a cocktail, in Danish or English, in the city centre: `citizen event list --from <day> --to <day>` for Citizen, the cocktail bar on Valkendorfsgade (Cocktails & Comedy in Danish most Monday to Wednesday evenings at 18, in English some Thursdays at 19; a ticket from 75 kr.; now and then a live podcast), plus what Billetto lists.
  - concerts (rock, pop, indie, hip hop, electronic, metal): `vega event list --from <day> --to <day>` for VEGA's own calendar (Store VEGA, Lille VEGA, Ideal Bar; `--query` for an artist or genre; `soldOut` and `cancelled` say what can still be booked), plus what Billetto and KultuNaut list. Rock, blues, jazz and tribute bands for a grown-up crowd: `femoeren event list --from <day> --to <day>` for Musikforeningen 5-øren's concerts (Poolen on Refshaleøen, Kulturhuset Islands Brygge and other halls; only a few a month; `area` `outside` is Skottegårdsskolen in Kastrup or further out). On Nørrebro: `rust event list --from <day> --to <day>` for RUST (indie and international names, metal and tribute bands under RUST In Peace, free Latin nights at its bar Conga on Wednesdays; `soldOut` says what can still be booked).
  - a football match or a big stadium concert: `parken event list --from <day> --to <day>` for Parken's own calendar (F.C. København's matches there, stadium concerts; often only a few events, months apart), plus what KultuNaut lists.
  - a fair, a festival, a gaming or sports event over a weekend (a ski sale, a home and design fair, a gaming week, a fitness race): `bellacenter event list --from <day> --to <day>` for Bella Center Copenhagen's public events in Ørestad (only a handful a year, each over two to four days; no clock: its `url` gives the opening hours).
  - dancing, salsa, a Latin party: `salsaacademy event list --from <day> --to <day>` for Copenhagen Salsa Academy's socials, Saturday matinées and workshops in Vanløse (only a few a month; an intro class is often part of a social, so beginners can come), plus what KultuNaut and Billetto list.
  - queer or LGBT+ community, a calm social evening (book clubs, Ace/Aro+ and trans cafés, poetry nights, crafts, board games, Danish language café): `thepond event list --from <day> --to <day>` for The Pond on Nørrebro (its page rarely states a price: null is unknown, not free).
  - a cosy pub evening with live music (jazz, viser, sing-along) or a pub quiz: `jernbanecafeen event list --from <day> --to <day>` for Jernbanecaféen by Central Station (most evenings 19–22; the quiz on the third Tuesday of the month), plus `absalon event list` and what KultuNaut lists. In Sydhavnen: `rallys event list --from <day> --to <day>` for Rallys, the café and craft beer bar on Mozartsvej (its monthly pub quiz, usually a Wednesday at 18:30, sign-up by e-mail; tap takeovers now and then).
  - wine: a wine quiz, a champagne or wine tasting with a fixed seating, a knitting club over a glass: `sydhavnensvinbar event list --from <day> --to <day>` for Sydhavnens Vinbar in Sydhavnen, its Minibaren next door and Cellar4 in the city centre (only a few a month, and they sell out early: `soldOut` says so), plus what Billetto and KultuNaut list.
  - meeting someone new, for singles (speed dating, a mingle evening, a singles party): `forelsketienfart event list --from <day> --to <day>` for Forelsket i en fart (speed dating by age group, 15 men and 15 women, about 2.5 hours, often a Saturday afternoon or a weekday evening; tickets are sold per gender and sell out: `soldOut` is true only when every ticket is; the place is on the event's page, not in the row), plus what Billetto lists.
  - stand-up comedy in Danish, a free open mic, or a small jazz, blues or americana concert in a café, in Frederiksberg: `bartof event list --from <day> --to <day>` for Bartof Café on Nordre Fasanvej (a free stand-up open mic most Tuesdays at 20:00, come early; concerts on other evenings and weekend afternoons, in winter as Vinterjazz, tickets on Billetto via `ticketUrl`). Not Bartof Station on Solbjergvej, which Billetto and KultuNaut list.
  - blues, jazz, americana or a jam in a late bar in the city centre: `mojo event list --from <day> --to <day>` for Mojo Blues Bar on Løngangstræde (live music nearly every evening, usually 21:00, often free; a sold-out concert says so only on its page, `url`).
  - a museum by day, a guided tour, also with children or in English: `nationalmuseet event list --from <day> --to <day>` for Nationalmuseet's tours (Klunkehjemmet, the Viking tour in English, family tours at weekends; a row per start; no price; `allDay` names the exhibitions), `smk event list --from <day> --to <day>` for SMK's (15-minute tours of one work, family tours, the open workshop Værkstedet for children and grown-ups, and SMK Fridays, free evenings with art and music a few times a year; "Gratis med entrébillet" still needs the museum's ticket), plus what kulturKBH and KultuNaut list.
  - something alternative or underground by the water (a party, a concert, a market, a get-together), in the city centre: `pylonen event list --from <day> --to <day>` for Pylonen, the cultural free zone under Langebro (a few events a week in season; parties often run past midnight, `endDate` says when it ends; `organiser` names the group behind the night).
  - in English, for internationals or expats (a church service, babysalmesang or a playroom with a baby, a community group): `ffi event list --from <day> --to <day>` for Folkekirken for Internationals, the Danish church's English-language congregation (the Sunday jazz service at Eliaskirken, Vesterbro, babysalmesang and the Friday playroom on the Church Ship in Sydhavnen, concerts, potlucks, grief and men's groups; `types` names the kind, `ticketUrl` the sign-up when one is needed).
  - a neighbourhood café, bar or small venue that posts its events only on Facebook: `facebook event list --page <page> --from <day> --to <day>`, a `--page` for each Facebook page the user names, and for the pages the map follows ([facebook-pages.json](https://github.com/hoaj/cph-activities/blob/main/server/data/facebook-pages.json)).
  - club nights, DJs, electronic music (only when everyone is 18 or older): `culturebox event list --from <day>` for Culture Box (18+) and `hangaren event list --from <day>` for Hangaren (its limit is usually 20, so check `ageFrom` against the youngest), `rust event list --from <day> --query natklub` for RUST's hip hop nightclub on Fridays and Saturdays (21+), plus what Billetto and KultuNaut list, and give https://ra.co/events/dk/copenhagen for the user to open themselves. Never fetch ra.co, nor a `ticketUrl` that points there: its terms forbid automated access.

Done when every source the brief needs has answered, or failed with an `error.kind` you will mention.

## 3. Shortlist

Merge the duplicates (see *Merging* below), then cut everything that does not fit the brief:

- **Age:** nothing 18+ (club nights, bars, natfest, wine tastings) when someone is under 18; nothing for small children when the youngest is a teenager or older (`ageFrom` far below the youngest's age, "For børn", baby and family events, and in sources without an age, such as Billetto, a title or text that addresses children); for small children, events made for them first, and cut what is adult, 18+ or has an age limit above the child; an event that says nothing about age is *unknown*, not a no (see *Missing information* below).
- **Fit:** judge each event from its `description`, `categories`, audience and `ageFrom`, not from its title, and cut those whose description shows they do not fit the brief (a course when the user wants a one-off evening, an event for professionals, a children's activity for adults). Without a description (brugbyen's list has none; teaterbilletter and kglteater give none today), say you do not know what it is: read its page through the link, or keep it out of the main suggestions. For brugbyen, read the description of the 2-3 events you are about to suggest with `brugbyen event show --url <the event's url>` (never for a whole day's list: it is one request per event).
- **Time:** inside the window, and with time to get from one stop to the next.
- **Budget:** inside it; free first for a free brief. Where a source gives no price (KultuNaut's and brugbyen's lists, most of Absalon; their `event show` reads one event's), keep the item only if it fits otherwise, and write "pris ikke oplyst".
- **Missing information:** a filter never removes an event only because the field it looks at is missing. With no category, price, start time or age, the event is *unknown*: keep it, rank it after the ones that surely fit, say what is missing ("pris ikke oplyst", "tid: se siden") and judge it from its description. Cut an event only when the data contradicts the brief (a known price above the budget, 18+ for a minor, a start outside the window).
- **Mood:** what matches the mood; drop courses, season passes and Billetto rows with `ongoing: true` unless asked (a weekly course is not `ongoing`: go by its title and the number of `days`).

Then look for a **thread**: a festival, a theme or a venue that several sources point to on that day (e.g. a gaming festival across brugbyen, Billetto and KultuNaut). A thread makes one strong suggestion out of many rows: show the two to four of its events that fit best and have clear times, not all of them. Rank by fit to the brief, then by the user's chance of liking it (a premiere, a thread, a good price, a place the sources agree on).

Done when you hold at most five suggestions, each fitting every part of the brief by its description, and you can say in one line why each fits.

## 4. Answer

- **Bedste bud** first: what, when, where, price and link, and one line on why it fits *them*.
- Then two to four alternatives of a different kind (e.g. one active, one cultural, one social), each with time, place, price and link.
- When it helps, a simple plan for the day or evening (activity → food → event) with times that fit together.
- Say what you assumed from the defaults, in one line.
- End with one offer to go further: "Vil du have flere koncerter, noget billigere, eller noget for søndag?"

Keep it to these suggestions. Show more only when the user asks for more, for a list, or for one kind of thing in full.

- Brugbyen rows carry `date` (the day searched); when `timeMayDiffer` is true, say the time shown is from another date and the user should check the page.
- A Billetto series is given on its first day in the search: `days` lists the others, so on a weekend look for the second day there. When `timeMayDiffer` is true, the time is another date's: say so, and let another source's time lead.
- Billetto rows with several `times` are one event with several slots: give the first and the last slot ("11:00–13:30, hver halve time").
- A source that failed: answer from the others and say which one is missing and why (its `error.kind`).

## Sources

| Source | Skill and command | Gives | Booking |
|---|---|---|---|
| kulturKBH | `kulturkbh event list` | Hand-picked, mostly free or cheap culture: talks, exhibitions, music, film, theatre, food, runs; merges its own duplicates (`alsoAt`) | Link to the organiser's page |
| Billetto | `billetto event search` | Small venues, culture houses, libraries, clubs, comedy, workshops, courses, church concerts; prices; slots grouped (`times`, `slots`) | Link to the ticket page |
| KultuNaut | `kultunaut event list` (`genre list`; `event show --url <url>` for one event's price, address and text) | The broadest calendar: concerts, theatre, cinema, exhibitions, talks, church, sport, children; no prices in the list; can return hundreds a day | Link to the event's KultuNaut page |
| brugbyen | `brugbyen event list` (`filter list`; `event show --url <url>` for one event's price, address, days and text) | The municipality's culture houses, libraries and halls; filters on the site for audience, free, category and district; no prices in the list; sometimes slow | Link to the event's brugbyen page |
| teaterbilletter | `teaterbilletter show list` (`category list`; `billetten availability list --from <day>` (by `eventNo`) or `folketeatret show list --production <id from bookingUrl>` for whether a show is sold out) | Theatre, revue, stand-up, musicals, opera, ballet, children's theatre, new circus at 100+ theatres; price range and age limit (`ageFrom`) | The seller's ticket page (`bookingUrl`) |
| kglteater | `kglteater show list` (`genre list`, `stage list`) | Det Kongelige Teater (Operaen, Gamle Scene, Skuespilhuset): opera, ballet, plays, musicals, dance, concerts; cheapest price and availability, top price and age with `--details`; not part of teaterbilletter | The performance's page on kglteater.dk (`url`) or the ticket link (`bookingUrl`) |
| absalon | `absalon event list` (`category list`; `understory availability list --company 9cb90a4674d340d1962b92603c06db31 --experience <id> --from <day>` for whether an event's `experienceIds` are sold out that day) | Folkehuset Absalon (Vesterbro): communal dinners, dance, yoga, workshops, ceramics, bingo, quiz, parties, concerts, markets, children's activities | The event's page on absaloncph.dk |
| culturebox | `culturebox event list` | Club nights at Culture Box (18+): opening hours past midnight, lineup per room, entrance price; a night stays on the date it opens | The night's page (`url`) or the ticket link (`ticketUrl`, often ra.co: never fetch it) |
| visitorservice | `visitorservice market list` | Christmas markets from the municipality's Visitor Service: each open day's hours, place, price, `indoor` when the page says; no flea markets | The market's page on visitorservice.kk.dk |
| hangaren | `hangaren event list` | Club nights at Hangaren (Refshaleøen): start and end (a night past midnight stays on its start date), line-up, price range, `ageFrom` | The event's page (`url`) or the ticket seller (`ticketUrl`), which the user opens; never fetch it |
| vega | `vega event list` | Concerts at VEGA (Vesterbro): concert start and doors, hall, price, genres, `soldOut`, `cancelled` (also when moved) | The concert's page (`url`) or the ticket seller (`ticketUrl`), which the user opens; never fetch it |
| icc | `icc event list` | English-language improv comedy shows of ICC – Improv Comedy Copenhagen (The ICC Theatre, Frederiksholms Kanal 2): start and end, venue, `soldOut`, `ageFrom`, description; no price | The show's booking page (`url`), which the user opens |
| rort | `rort event list` | Rört (sauna, café and movement studio, Thoravej 35, NV): community evenings, sauna rituals, workshops, courses, family classes and retreats; start and end, category, non-member price (`priceDKK`) and the member / non-member line, `soldOut`, `cancelled`; no open sauna hours or regular classes | The events page at the event (`url`) or the booking page (`ticketUrl`, asks the user to sign in), which the user opens; never fetch it |
| parken | `parken event list` | Parken Stadion (Østerbro): F.C. København's matches there and stadium concerts, date and start; no price or text | The event's page on parkenstadion.dk (`url`), which links to the ticket sale |
| salsaacademy | `salsaacademy event list` | Copenhagen Salsa Academy (Vanløse): salsa socials, matinées and workshops, start, price range and the evening's programme in `description` | The ticket page (`ticketUrl`) on copenhagensalsaacademy.dk |
| jernbanecafeen | `jernbanecafeen event list` | Jernbanecaféen (Vesterbro, by Central Station): live music and the monthly pub quiz, start and end, the price when the text states one (the quiz's fee), the event's short text | The event's page on jernbanecafeen.dk (`url`) |
| rallys | `rallys event list` | Rallys (Sydhavnen, Mozartsvej 9): the monthly pub quiz, tap takeovers and the odd pub crawl, start, place, price, the host's text (it names how to sign up) | The event's Facebook page when the list links one, else the events list on rallys.dk (`url`); a sign-up link (`ticketUrl`) when the text gives one |
| femoeren | `femoeren event list` | Musikforeningen 5-øren (Amager): concerts in the halls it rents, start, place, price as the site writes it, `soldOut`, `cancelled`, the concert's text | The concert's page on 5oeren.dk (`url`) or the ticket seller (`ticketUrl`), which the user opens |
| ffi | `ffi event list` | Folkekirken for Internationals (English-language church, mostly Eliaskirken on Vesterbro and the Church Ship in Sydhavnen): services, babysalmesang, playroom, concerts and groups, start and end, place and address, event type (`types`), the calendar's text, `cancelled` and `soldOut` when the title says so; no price (`free` when the text says so) | The event on FFI's calendar (`url`) or the sign-up page (`ticketUrl`), which the user opens |
| bellacenter | `bellacenter event list` | Bella Center Copenhagen (Ørestad): its public fairs, festivals, sports and gaming events, one row per day with the first and last day, the organiser's text; trade events and congresses with `--include-trade` | The organiser's page (`url`), or Bella Center's events page when the card links none |
| bartof | `bartof event list` | Bartof Café (Frederiksberg, Nordre Fasanvej 46): the free weekly stand-up open mic and concerts (Vinterjazz in winter), start, price, `soldOut`, the event's text | The ticket page on Billetto (`ticketUrl`) for a concert, else the programme on bartofcafe.dk (`url`) |
| citizen | `citizen event list` | Citizen (Indre By, Valkendorfsgade 22): stand-up comedy nights in Danish and English, live podcasts and the odd party, start, cheapest ticket (`priceDKK`), `soldOut`; no text | The showing's booking page (`ticketUrl`) or the show's page on citizencph.dk (`url`), which the user opens |
| parkrun | `parkrun event list` | The parkruns in Copenhagen (Fælledparken, Amager Fælled, Amager Strandpark, Damhusengen): free, timed 5 km runs or walks every Saturday at 09:00 and on extra days (New Year's Day), the event's point, `cancelled` | The event's page on parkrun.dk (`url`), where the user registers (free) for a time |
| cykom | `cykom event list` | CYKOM's public activities in Copenhagen and Frederiksberg: free drop-in run-club runs, the odd ride or run with sauna; start and end, meeting point when the text names one (`venue`, `address`; else the organiser), organiser, `capacity`, `cancelled`, the organiser's text | The activity's page on explore.cykom.com (`url`); signing up is in CYKOM's app |
| sydhavnensvinbar | `sydhavnensvinbar event list` | Sydhavnens Vinbar (Sydhavnen, Borgbjergsvej 52), its Minibaren (no. 54) and Cellar4 (Indre By): wine quizzes, champagne and wine tastings with a row per seating, the knitting club; start, price per person, `soldOut`, `cancelled`, the event's text; no tastings on request, which have no day | The event's page in the bar's shop with the date chosen (`ticketUrl`), which the user opens |
| forelsketienfart | `forelsketienfart event list` | Forelsket i en fart's singles events in Copenhagen: speed dating by age group, mingle evenings (Pool, Matchbox) and parties; when the doors open (speed dating), cheapest ticket (`priceDKK`), `soldOut`, the text and the page that sells the ticket; no place (it is on that page) | The events in Aarhus and other cities. |
| mojo | `mojo event list` | Mojo Blues Bar (Indre By, Løngangstræde 21C): blues, jazz, americana and jam nights nearly every evening, start, price (often free), a line about the band; a sold-out concert only says so on its page | The event's page on mojo.dk (`url`) or the ticket seller (`ticketUrl`), which the user opens |
| nationalmuseet | `nationalmuseet event list` | Nationalmuseet (Indre By, Ny Vestergade 10): guided tours, family tours and tours in English, a row per start with its end, type (`types`) and text, about a month ahead; `allDay` names the exhibitions and daily family games; no prices | The event's page on nationalmuseet.dk (`url`) |
| rust | `rust event list` | RUST (Nørrebro, Guldbergsgade 8): concerts, the weekend's nightclub (21+), metal and tribute bands, free Latin nights at Conga; doors and start, price, `ageFrom`, `soldOut`, the event's text; a concert in another house is marked by its `venue` | The ticket seller (`ticketUrl`), which the user opens, or the programme on rust.dk (`url`) |
| smk | `smk event list` | SMK, Statens Museum for Kunst (Indre By, Sølvgade 48): guided tours, family tours, the open workshop and SMK Fridays, a row per showing with start, end and price as the museum writes it (`priceText`; the entrance usually comes on top), about a year ahead; no exhibitions | The event's page on smk.dk (`url`) or the ticket shop (`ticketUrl`), which the user opens |
| pylonen | `pylonen event list` | Pylonen (under Langebro, Christians Brygge): parties, concerts, markets and get-togethers, start and end (a night past midnight stays on its start date), organiser, entrance price, the event's text | The event's page on pylonen.horse (`url`) or the ticket seller (`ticketUrl`), which the user opens |
| dyremark | `dyremark event list` | Børnenes Dyremark (children's farm in Karens Minde park, Wagnersvej 19, Sydhavnen): its open days such as the Christmas tree sale, opening hours (an event over several days is a row per day, with the first and last day), price as the site writes it, the event's text; the waitlist sign-up evenings are left out | The event's page on boernenesdyremark.dk (`url`) |
| loppemarkeder | `loppemarkeder event list` | Flea, swap and Christmas markets from the national calendar Loppemarkeder.dk, kept to Copenhagen: hours (a market over several days is a row per day), place, the site's categories; no prices | The market's page (`url`) or the organiser's own (`website`, often Facebook) |
| migogkbh | `migogkbh event list` | MigogKBH's editorial calendar: single-day events (concerts, talks, markets, family and Christmas events), start and end, place or only a district, categories, cheapest ticket (`priceDKK`, 0 is free); multi-day runs only counted (`skipped.severalDays`) | The event's page on migogkbh.dk (`url`) or the ticket seller (`ticketUrl`), which the user opens |
| thepond | `thepond event list` | The Pond (Nørrebro), a queer/LGBT+ café and community space: book clubs, cafés, poetry nights, crafts and games, start and end, the page's short description; a price only when the excerpt states one | The event's page on thepondcph.com (`url`) |
| facebook | `facebook event list` | The upcoming events of the Facebook pages named with `--page` (cafés, bars, small venues), read signed out: start, place (an address the host typed, or none), host, `cancelled`; no price or text | The event on Facebook (`url`), which the user opens; never fetch it |

Every source is limited to Københavns and Frederiksberg Kommune by default (`area`).

## Merging

The sources often list the same event; one may be more current or say more. Merge them into one event; never just drop one.

**Same event** when all of these hold:

1. Same date (a brugbyen row's `date`).
2. Start times within 30 minutes of each other, or one of them has no time.
3. The same title once both are normalised (lower case, accents kept, punctuation, emoji and quotes removed, whitespace collapsed), or one title containing the other ("Vin & Videnskab: Mikroorganismer" and "Vin & Videnskab: Mikroorganismer – nyt fra forskningsfronten").

**Same place** when, after normalising the venue names (lower case, punctuation removed, only the part before the first `,`, `|` or ` - `, a leading "kulturhuset", "spillestedet" or "teatret" dropped), one contains the other: "Koncertkirken, Blågårds Plads" and "Koncertkirken"; "SALIG" and "Salig"; "Kulturhuset Krudttønden" and "Krudttønden"; "KLEIN - Sydhavnens spillested || Karens Minde Kulturhus" and "KLEIN". Venues still different after that are a conflict.

**Probably the same event** when the titles differ but the date, the exact start time and the place match, and the price agrees if both give one: merge, and say so ("kulturKBH kalder det 'Juletræstænding', Billetto 'Syng julen ind' — samme tid og sted").

**Markets:** the same date and the same place are the same market, even when titles or hours differ (visitorservice, KultuNaut, brugbyen). Keep visitorservice's `days` for the hours.

**Field by field**, keep the most specific value:

| Field | Keep |
|---|---|
| time | an exact time over none |
| price | a number or range over a pointer ("Se billetsiden"); "free" from either; teaterbilletter's `priceMinDKK`–`priceMaxDKK` for theatre, kglteater's for Det Kongelige Teater (it is not in teaterbilletter, so its price replaces KultuNaut's missing one); KultuNaut's and brugbyen's lists have none (their `event show` may) |
| age limit | teaterbilletter's or kglteater's `ageFrom` |
| description | the longer one |
| venue and address | the one with a street and postcode |
| on sale / sold out | Billetto's; kglteater's `availability` for its own performances; for teaterbilletter's shows `billetten availability list` (by `eventNo`, date and time) or `folketeatret show list` (a `bookingUrl` at billet.folketeatret.dk) |
| links | every source's: the ticket link first, then the others as "more info" |

**When they disagree** on time, price or place, Billetto leads (it sells the tickets, so it is usually the most current) unless its `timeMayDiffer` is true, and kglteater leads for Det Kongelige Teater's own performances. Show both values and who says what: "Billetto: Chr. Hansen Auditorium; kulturKBH: Universitetets Festsal — tjek billetsiden."

## When NOT to use

- A question about one source only: use that skill directly.
- Booking, buying or signing up: no skill here does it.
- Places that have no times (a park, a harbour bath, a disc golf course): no source here covers them yet.
