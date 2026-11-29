# Copenhagen events

The public map website of what happens in Københavns and Frederiksberg Kommune on a day, collected from ten sources.

## Language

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

**Window**:
The part of a day a visitor looks at; by default from now to the end of the day.
_Avoid_: Period, range

**Open hours**:
The hours of an event one can come and go during, such as a market. An event with open hours is in the window while it is open; any other event is in it by its start.
_Avoid_: Duration

**Ongoing**:
A row that spans several days without saying which of them it is on. It is not an event.
_Avoid_: Long-running event

**Out of scope**:
A KultuNaut row for sports training, a course, a church service or a cinema screening. It is kept but not shown.
_Avoid_: Noise, filtered
