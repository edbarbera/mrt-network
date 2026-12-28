# City data contract

A city is a folder, `src/cities/<city>/`, of plain JSON. The engine knows nothing about Singapore.

Rules: never invent a fact. Unknown = omit the field. Every non-obvious claim carries a source URL.

## Station ids
kebab-case English name, ASCII, apostrophes dropped: `dhoby-ghaut`, `one-north`, `harbourfront`, `haw-par-villa`,
`macpherson`, `gardens-by-the-bay`. One physical interchange = one station with several stops.

## lines.json: `Line[]`
```ts
type Line = {
  id: string            // "NSL" "EWL" "CGL" "NEL" "CCL" "DTL" "TEL" "BPL" "SKL" "PGL" "JRL" (future) "CRL" (future)
  name: string; short: string // "North South Line", "NS"
  color: string         // hex, everyday public colour
  mode: "mrt" | "lrt"; operator: string
  opened?: string       // ISO; omitted if not open yet
  expected?: string     // year or ISO, future lines
  loop?: boolean
  branches: string[][]  // ordered station ids; a closed loop repeats its first id at the end
}
```
## stations.json: `Station[]`
```ts
type Station = {
  id: string; name: string
  names: { zh?: string; ta?: string; ms?: string }
  lat: number; lng: number
  stops: { code: string; line: string; opened?: string; expected?: string; // ISO date, or year when only year known
           level: "underground" | "elevated" | "at-grade" }[]
  exits: { code: string; lat: number; lng: number }[]
  depthM?: number       // metres below ground, only when a source states it
  wiki?: string         // Wikipedia title
}
```
## shapes.json: `Record<"LINE:fromId:toId", [lng, lat][]>`
Track geometry between consecutive branch stations, in branch order, simplified (~8 m tolerance, 5 decimals).

## ops.json
```ts
type Ops = {
  asOf: string; sources: string[]
  runMinutes: Record<"LINE:fromId:toId", number>   // in branch order, ride + dwell
  headways: { line: string; peak: [number, number]; offPeak: [number, number] }[] // minutes
  transfers: { station: string; from: string; to: string; minutes: number; note?: string }[]  // line ids
  fares: { effective: string; source: string; adultCard: { upToKm: number; cents: number }[] }
}
```
## stories/*.json: `Story[]`
```ts
type Story = {
  id: string            // station id
  origin?: string       // where the NAME comes from, 1-2 sentences, own words
  hook: string          // one vivid, true sentence: why get off here. max 110 chars
  see: { name: string; note: string; free?: boolean; indoor?: boolean }[]  // 1-4, within ~15 min walk
  eat: { name: string; note: string }[]                                    // 0-3 hawker centres / food places
  design?: string       // station art or architecture, 1 sentence
  sources: string[]
}
```
## timeline.json: `Milestone[]`, future.json, notices.json
```ts
type Milestone = { date: string; title: string; body: string; lines: string[]; stations?: string[]; source: string }
type Notice = { id: string; title: string; body: string; lines: string[]; stations: string[]; from: string; to: string; source: string }
```

## exits.json: `Record<stationId, Way[]>`

What each exit leads to, built by `scripts/build-exits.mjs`; do not edit by hand. The type is `Way` in `src/lib/types.ts`. Codes are
the ones in `stations.json`. Exits the source does not know are left out, and the site says it has no list for them. Tanah Merah is
one: LTA's file still calls its exits A and B, the source calls them 1 and 2, and which is which is not certain.

## plans/<station>.json: `Plan`

The map of a station and its list of floors, built by `scripts/build-station-plans.mjs`; do not edit by hand. The type is `Plan` in
`src/lib/types.ts`. Only open stations have one, and a station without one simply shows no map. Names are placed by the script, so
nothing overlaps at any size. Floors that read badly once shortened are written out in `FLOORS` in the script. The platforms and
floors come from [sg-mrt](https://github.com/satviksinha/sg-mrt) at a fixed commit; its licence is in `docs/LICENSE-sg-mrt.txt`.

## Fields added for accuracy

The ones in `lines.json` and `stations.json` are set in `scripts/build-network.mjs`, so a rebuild keeps them.

- `lines.json` `apart`: at this station no train runs through between any two neighbours in the same list, so the router adds a change. Used where a spur joins (Promenade) and where LRT loops begin.
- `stations.json` `stops[].passedFrom`: the day trains began to run through a stop that opened later, such as Dover or Hume. The Years map draws the track from then, so the line has no false gap.
- `lines.json` `shuttle`: some trains from these stations turn back early at quiet times. Shown as a note on the trip.
- `notices.json` `hours`: `"later"` when trains run later than usual on that service day, `"usual"` when a line is left out. While a `"later"` notice is in force, the app never says a trip is too late.
- `CityMeta.opensAt`: the minute of the day a new station admits passengers. Until then it counts as shut.
- `CityMeta.lateNights`: rough extra minutes on announced late nights. Only the drawn trains use it.

## timetable.json

Every train of a weekday, Saturday and Sunday (or holiday), built by `scripts/build-timetable.mjs`; do not edit it by hand. The type is `Timetable` in `src/lib/timetable.ts`. A `days` key can also be a date, for a night with special hours: it replaces the usual timetable that day for the lines it contains. The script also writes `runMinutes` and `headways` in `ops.json`.

`src/lib/services.ts` answers first and last trains from it, `departures` in `src/lib/timetable.ts` the next trains, `src/lib/sheet.ts` lays out the full timetable page (`/sg/<station>/timetable`), and `src/lib/trains.ts` draws them.

**To do before 31 December 2026:** run the script again and check that New Year's Eve is included.
