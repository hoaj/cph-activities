# hvaskerder

The public map website of what happens in a city on a day, Copenhagen first, collected from more than seventy sources.

## Language

**City**:
One of the cities the website is for, by the word in its address: `kbh`, `svendborg`. Copenhagen is Københavns and Frederiksberg Kommune together. A CLI is asked for one with `--city`.
_Avoid_: Area (a part of a city), place, town, cph

**CLI**:
The program that reads one website, a skill in `skills/`. One CLI serves every city its website covers.
_Avoid_: Scraper, crawler

**Maintainer routine**:
The one Claude Code routine that takes the repo's issues, checks the analysis each week and reports the generator's faults.
_Avoid_: Drift fixer, judge

**Source**:
A website the events come from, such as KultuNaut or Billetto.
_Avoid_: Provider, feed

**Row**:
One listing of something happening, as a single source gives it.
_Avoid_: Item, hit

**Event**:
One title at one place at one start time, joined from one or more rows. Two showings of a play on the same day are two events.
_Avoid_: Activity, show, occurrence, arrangement

**Lead**:
The row an event takes its fields and its main link from; the other rows only fill what it lacks.
_Avoid_: Primary, master

**Place**:
Where an event is held: a venue or an address, whatever its rooms and floors. It has one point or none, and one pin on the map.
_Avoid_: Location, venue (that is a row's own text)

**Point**:
A place's coordinates. A place without one is in the list but not on the map.
_Avoid_: Location, position

**Area**:
One of Copenhagen's ten districts (bydele) or Frederiksberg.
_Avoid_: District, neighbourhood, region

**Day**:
From 05:00 to 05:00 the next morning, so a night belongs to the evening it began.
_Avoid_: Date (the calendar's)

**Ongoing**:
A row that spans several days without saying which of them it is on. It is not an event.
_Avoid_: Long-running event

**Out of scope**:
A KultuNaut row for sports training, a course, a church service or a cinema screening, or a row of any source that calls itself a training. It is kept but not shown.
_Avoid_: Noise, filtered

**Analysis**:
What an LLM reads out of an event, once: its category, whether it is for children, free, in English, outdoors, and whether it belongs. The page filters on it.
_Avoid_: Tags, classification, enrichment

**Category**:
One of the analysis's thirteen kinds of event, such as koncert or marked. An event has exactly one; a source's own categories are not it.
_Avoid_: Genre, type
