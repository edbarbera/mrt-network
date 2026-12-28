export type LngLat = [number, number];
export type Level = "underground" | "elevated" | "at-grade";

export type Line = {
  id: string; name: string; short: string; color: string; mode: "mrt" | "lrt"; operator: string;
  opened?: string; expected?: string; loop?: boolean; branches: string[][];
  /** At this station no train runs through between any two of the neighbours listed together: you change. */
  apart?: Record<string, string[][]>;
  /** Some trains from these stations go no further than `to` at quiet times. */
  shuttle?: { from: string[]; to: string; note: string; source: string };
};
export type Stop = {
  code: string; line: string; opened?: string; expected?: string; level: Level;
  /** Only where trains ran through before the stop opened: the day they began to. */
  passedFrom?: string;
};
export type Exit = { code: string; lat: number; lng: number };
/** What an exit leads to, nearest and best known first. `closed` says for how long in words, `until` is the last day if known. */
export type Way = { code: string; to: string[]; closed?: string; until?: string };
export type Station = {
  id: string; name: string; names: { zh?: string; ta?: string; ms?: string };
  lat: number; lng: number; stops: Stop[]; exits: Exit[]; depthM?: number; wiki?: string;
};
export type Ops = {
  asOf: string; sources: string[];
  runMinutes: Record<string, number>;
  headways: { line: string; peak: [number, number]; offPeak: [number, number] }[];
  transfers: { station: string; from: string; to: string; minutes: number; note?: string }[];
  fares: Fares; faresNext?: Fares;
};
export type Fares = { effective: string; source: string; adultCard: { upToKm: number; cents: number }[] };
export type Place = { name: string; note: string; free?: boolean; indoor?: boolean };
export type Story = {
  id: string; origin?: string; hook: string; see: Place[]; eat: Place[]; design?: string; sources: string[];
};
export type Milestone = { date: string; title: string; body: string; lines: string[]; stations?: string[]; source: string };
export type Future = Omit<Milestone, "date"> & { date?: string; dateLabel?: string; status?: string };
export type Notice = {
  id: string; title: string; body: string; lines: string[]; stations: string[]; from: string; to: string; source: string;
  /** Set when the notice is about operating hours: trains run later than usual, or as usual despite others. */
  hours?: "later" | "usual";
};
export type Fact = { text: string; stations?: string[]; lines?: string[]; source: string };
/** A station and the streets around it. Metres from the middle of the map, east and south positive; strings are SVG paths. */
export type Plan = {
  half: number; roads: { big: string; mid: string; small: string }; buildings: string; shell: string; water: string;
  tracks: Record<string, string>; platforms: { x: number; y: number; turn: number; long: number; wide: number; lines: string[] }[];
  /** Drawn at bx, by when the true spot is too crowded. `stepFree` only where OpenStreetMap says. */
  exits: { code: string; x: number; y: number; bx?: number; by?: number; stepFree?: boolean }[];
  labels: { kind: "stop" | "road" | "place"; text: string[]; x: number; y: number; turn?: number; line?: string }[];
  /** Top to bottom. A line's id inside the words is shown as its code. */
  floors: { level: string; has: string[] }[];
};
export type Land = { outline: LngLat[][]; water: LngLat[][]; green: { name: string; ring: LngLat[] }[] };

/** Live readings, normalised across cities. `state` is always shown to the reader. */
export type Feed<T> = { state: "live" | "stale" | "off" | "error"; at?: string; source: string; data?: T; message?: string };
export type StationWeather = {
  tempC?: number; humidity?: number; wbgtC?: number; heat?: "Low" | "Moderate" | "High"; rainMm?: number; forecast?: string;
};
export type LiveWeather = {
  stations: Record<string, StationWeather>;
  rain: { lat: number; lng: number; mm: number }[];
  city: { tempMin?: number; tempMax?: number; psi?: number; pm25?: number; uv?: number; outlook?: string };
};
export type Alert = { line: string; stations: string[]; direction?: string; message: string; freeBus?: string; shuttle?: string };
export type LiveAlerts = { normal: boolean; alerts: Alert[]; messages: { text: string; at: string }[] };
export type Crowd = "low" | "moderate" | "high";
export type LiveCrowd = Record<string, Crowd>; // station id -> level
export type LiftNotice = { station: string; line?: string; text: string };
export type Live = {
  now: string;
  weather: Feed<LiveWeather>; alerts: Feed<LiveAlerts>; crowd: Feed<LiveCrowd>; lifts: Feed<LiftNotice[]>;
};
