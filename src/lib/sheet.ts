import type { CityMeta } from "@/cities";
import { serviceDay } from "./lastTrain";
import type { Network } from "./network";
import { heading, type DayKind, type Way } from "./services";
import { departures, minute, type Departure, type Timetable } from "./timetable";

/** `iso` is the date the times are looked up for: today, or the next day of that kind. */
export type Day = { key: string; kind: DayKind; iso: string; today: boolean };
/** The days with a timetable of their own: the three usual kinds, and any date to come with special hours. */
export function daysToShow(t: Timetable, meta: Pick<CityMeta, "holidays">, today: { iso: string; kind: DayKind }): Day[] {
  const on = (iso: string) => serviceDay({ iso, minutes: 720, weekday: 0, hhmm: "", day: "weekday" }, meta).kind;
  const special = Object.keys(t.days).filter((k) => /^\d/.test(k) && k >= today.iso).sort();
  const soon = Array.from({ length: 14 }, (_, i) => new Date(Date.parse(today.iso) + i * 86400000).toISOString().slice(0, 10)).filter((iso) => !special.includes(iso));
  return [
    ...special.map((iso) => ({ key: iso, kind: on(iso), iso, today: iso === today.iso })),
    ...(["weekday", "sat", "sun"] as const).map((kind) => { const iso = soon.find((x) => on(x) === kind) ?? today.iso; return { key: kind, kind, iso, today: iso === today.iso }; }),
  ];
}

export type Leaving = { /** place in the day */ i: number; at: number; to: string; /** set on a train that goes somewhere other than the sheet says */ mark?: string; train: Departure };
export type Sheet = { to: string; marks: { mark: string; to: string }[]; hours: { hour: number; trains: Leaving[] }[] };
/** One direction for a whole day, as on a platform poster: hours down the side, minutes across. Hours after midnight carry on from 24. */
export function sheetFor(n: Network, id: string, way: Way, day: Day, asOf: string): Sheet {
  const going = departures(n, id, day.kind, day.iso).filter((d) => d.line === way.line && d.path[0] === way.next);
  const name = (d: Departure) => (d.sign && d.path[d.path.length - 1] === id ? d.sign : d.path.length === way.main.path.length ? way.label : heading(n, id, d, asOf));
  const all = going.map((train, i) => ({ i, train, at: minute(train.at), to: name(train) })), count = new Map<string, number>();
  for (const x of all) count.set(x.to, (count.get(x.to) ?? 0) + 1);
  // Named after where the signs point, unless hardly any train goes that far.
  const ranked = [...count].sort((a, b) => b[1] - a[1]).map(([to]) => to), usual = (count.get(way.board) ?? 0) * 4 >= all.length ? way.board : ranked[0], others = ranked.filter((to) => to !== usual);
  const marks = others.map((to, i) => ({ mark: String.fromCharCode(97 + i), to })), hours = new Map<number, Leaving[]>();
  for (const x of all) { const h = Math.floor(x.at / 60); hours.set(h, [...(hours.get(h) ?? []), { ...x, mark: marks.find((m) => m.to === x.to)?.mark }]); }
  return { to: usual, marks, hours: [...hours].map(([hour, trains]) => ({ hour, trains })) };
}
