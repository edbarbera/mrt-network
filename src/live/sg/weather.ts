import type { Feed, LiveWeather, Station, StationWeather } from "../../lib/types";
import { cached, freshness, type Reading } from "../cache";

const BASE = "https://api-open.data.gov.sg/v2/real-time/api/";
const SOURCE = "NEA via data.gov.sg";
const MIN = 60_000;
const HOUR = 60 * MIN;
const MAX_SENSOR_KM = 10;
const MAX_GAUGE_KM = 3;

type Point = { lat: number; lng: number };
type Sensor = Point & { value: number };
type HeatSensor = Sensor & { heat?: StationWeather["heat"] };
type Timed<T> = { at: number; data: T };
type Area = Point & { forecast: string };
type Forecast = { until: number; areas: Area[] };
type Outlook = { until: number; tempMin?: number; tempMax?: number; text?: string };

/** The API sends some numbers as strings, and gaps as null, "" or "NA". */
function num(x: unknown): number | undefined {
  const n = typeof x === "number" ? x : typeof x === "string" && x.trim() ? Number(x) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

function time(x: unknown): number {
  const t = typeof x === "string" ? Date.parse(x) : NaN;
  if (Number.isNaN(t)) throw new Error("reading has no timestamp");
  return t;
}

function latest<T>(items: T[] | undefined, stamp: (item: T) => unknown): T {
  if (!items?.length) throw new Error("no readings");
  return items.reduce((a, b) => (time(stamp(b)) > time(stamp(a)) ? b : a));
}

export function parseSensors(data: any): Timed<Sensor[]> {
  const reading = latest<any>(data.readings, (r) => r.timestamp);
  const places = new Map<string, any>(data.stations.map((s: any) => [s.id, s.location]));
  return {
    at: time(reading.timestamp),
    data: reading.data.flatMap((r: any) => {
      const place = places.get(r.stationId);
      const lat = num(place?.latitude), lng = num(place?.longitude), value = num(r.value);
      return lat === undefined || lng === undefined || value === undefined ? [] : [{ lat, lng, value }];
    }),
  };
}

export function parseWbgt(data: any): Timed<HeatSensor[]> {
  const record = latest<any>(data.records, (r) => r.datetime);
  return {
    at: time(record.datetime),
    data: record.item.readings.flatMap((r: any) => {
      const lat = num(r.location?.latitude), lng = num(r.location?.longitude), value = num(r.wbgt);
      if (lat === undefined || lng === undefined || value === undefined) return [];
      const heat = (["Low", "Moderate", "High"] as const).find((h) => h === r.heatStress);
      return [{ lat, lng, value, heat }];
    }),
  };
}

/** Highest region, so a city-wide figure never understates the air anywhere. */
export function parseRegional(metric: string) {
  return (data: any): Timed<number | undefined> => {
    const item = latest<any>(data.items, (i) => i.timestamp);
    const values = Object.values(item.readings[metric] ?? {}).flatMap((v) => num(v) ?? []);
    return { at: time(item.timestamp), data: values.length ? Math.max(...values) : undefined };
  };
}

export function parseUv(data: any): Timed<number | undefined> {
  const record = latest<any>(data.records, (r) => r.timestamp);
  const hour = latest<any>(record.index, (i) => i.hour);
  return { at: time(hour.hour), data: num(hour.value) };
}

export function parseTwoHour(data: any): Timed<Forecast> {
  const item = latest<any>(data.items, (i) => i.timestamp);
  const text = new Map<string, string>(item.forecasts.map((f: any) => [f.area, f.forecast]));
  return {
    at: time(item.timestamp),
    data: {
      until: time(item.valid_period.end),
      areas: data.area_metadata.flatMap((a: any) => {
        const forecast = text.get(a.name);
        const lat = num(a.label_location?.latitude), lng = num(a.label_location?.longitude);
        return !forecast || lat === undefined || lng === undefined ? [] : [{ lat, lng, forecast }];
      }),
    },
  };
}

export function parseOutlook(data: any): Timed<Outlook> {
  const record = latest<any>(data.records, (r) => r.timestamp);
  const { general } = record;
  return {
    at: time(record.timestamp),
    data: {
      until: time(general.validPeriod.end),
      tempMin: num(general.temperature?.low),
      tempMax: num(general.temperature?.high),
      text: general.forecast?.text,
    },
  };
}

/** Flat-earth distance; under 0.1% off at Singapore's size and latitude. */
export function km(a: Point, b: Point): number {
  const dy = (a.lat - b.lat) * 110.574;
  const dx = (a.lng - b.lng) * 111.32 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

function nearest<T extends Point>(to: Point, points: T[], maxKm: number, count: number) {
  return points
    .map((point) => ({ point, d: km(to, point) }))
    .filter((x) => x.d <= maxKm)
    .sort((a, b) => a.d - b.d)
    .slice(0, count);
}

/** Inverse-distance-squared mean of the nearest three reporting sensors. */
export function interpolate(to: Point, sensors: Sensor[]): number | undefined {
  const near = nearest(to, sensors, MAX_SENSOR_KM, 3);
  if (!near.length) return undefined;
  let sum = 0, weights = 0;
  for (const { point, d } of near) {
    const w = 1 / Math.max(d, 0.05) ** 2;
    sum += w * point.value;
    weights += w;
  }
  return sum / weights;
}

/** Published limits per 10 s: 6 calls without a key, 12 with a development key. Stay one or two under. */
const WINDOW = 10_500;
const starts: number[] = [];
let pausedUntil = 0;

async function takeTurn() {
  const burst = process.env.DATA_GOV_SG_API_KEY?.trim() ? 10 : 5;
  for (;;) {
    const now = Date.now();
    while (starts.length && now - starts[0]! >= WINDOW) starts.shift();
    const windowOpens = starts.length >= burst ? starts[starts.length - burst]! + WINDOW : 0;
    const wait = Math.max(pausedUntil, windowOpens) - now;
    if (wait <= 0) {
      starts.push(now);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

async function fetchData(path: string): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    await takeTurn();
    const key = process.env.DATA_GOV_SG_API_KEY?.trim();
    const res = await fetch(BASE + path, {
      headers: key ? { "x-api-key": key } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (res.status === 429) {
      const seconds = num(res.headers.get("retry-after")) ?? 10;
      pausedUntil = Math.max(pausedUntil, Date.now() + Math.min(Math.max(seconds, 1), 60) * 1000);
      if (attempt < 2) continue;
    }
    if (!res.ok) throw new Error(`data.gov.sg ${path}: HTTP ${res.status}`);
    const body = await res.json();
    if (body.code !== 0 || !body.data) throw new Error(`data.gov.sg ${path}: code ${body.code}`);
    return body.data;
  }
}

function endpoint<T>(path: string, parse: (data: any) => Timed<T>, ttl: number) {
  return cached(async () => parse(await fetchData(path)), { ttl, keep: 24 * HOUR });
}

export function createWeather(stations: Station[]) {
  // Listed by importance: the first five go out at once on a cold start, the rest wait for the rate limit.
  // TTLs sit a little under each publishing interval so a new reading is not missed for a whole cycle.
  const feeds = {
    temp: endpoint("air-temperature", parseSensors, MIN), // every minute
    rain: endpoint("rainfall", parseSensors, 3 * MIN), // every 5 minutes
    wbgt: endpoint("weather?api=wbgt", parseWbgt, 10 * MIN), // every 15 minutes
    forecast: endpoint("two-hr-forecast", parseTwoHour, 15 * MIN), // every 30 minutes
    humidity: endpoint("relative-humidity", parseSensors, MIN), // every minute
    outlook: endpoint("twenty-four-hr-forecast", parseOutlook, 30 * MIN), // a few times a day
    psi: endpoint("psi", parseRegional("psi_twenty_four_hourly"), 20 * MIN), // hourly
    pm25: endpoint("pm25", parseRegional("pm25_one_hourly"), 20 * MIN), // hourly
    uv: endpoint("uv", parseUv, 20 * MIN), // hourly, daytime only
  };

  async function read(budgetMs: number): Promise<Feed<LiveWeather>> {
    // On a cold start without a key these queue for ten seconds, so do not hold the response for them.
    const extrasMs = Math.min(budgetMs, 1_000);
    const [temp, rain, wbgt, forecast, humidity, outlook, psi, pm25, uv] = await Promise.all([
      feeds.temp.read(budgetMs), feeds.rain.read(budgetMs), feeds.wbgt.read(budgetMs),
      feeds.forecast.read(budgetMs), feeds.humidity.read(budgetMs), feeds.outlook.read(extrasMs),
      feeds.psi.read(extrasMs), feeds.pm25.read(extrasMs), feeds.uv.read(extrasMs),
    ]);
    const now = Date.now();

    // Sensor readings: flagged stale past `fresh`, dropped past `drop`, judged on the reading's own time.
    const sensors = <S extends Sensor>(r: Reading<Timed<S[]>>, fresh: number, drop: number) => {
      const age = r.value ? now - r.value.at : Infinity;
      if (!r.value?.data.length || age > drop) return undefined;
      return { at: r.value.at, stale: r.stale || age > fresh, data: r.value.data };
    };
    // City figures and forecasts are either still current or left out, so they never make the feed stale.
    const current = <T>(r: Reading<Timed<T>>, maxAge: number) =>
      r.value && now - r.value.at <= maxAge ? r.value : undefined;
    const valid = <T extends { until: number }>(r: Reading<Timed<T>>) =>
      r.value && now < r.value.data.until ? r.value : undefined;

    const core = {
      temperature: sensors(temp, 20 * MIN, 2 * HOUR),
      humidity: sensors(humidity, 20 * MIN, 2 * HOUR),
      rain: sensors(rain, 20 * MIN, HOUR),
      "heat stress": sensors(wbgt, 45 * MIN, 2 * HOUR),
    };
    const areas = valid(forecast);
    const day = valid(outlook);
    const city = { psi: current(psi, 4 * HOUR), pm25: current(pm25, 4 * HOUR), uv: current(uv, 2 * HOUR) };

    const measured = Object.values(core).flatMap((c) => c ?? []);
    const others = [areas, day, city.psi, city.pm25, city.uv].flatMap((x) => (x ? [{ at: x.at, stale: false }] : []));
    if (!measured.length && !others.length) {
      return { state: "error", source: SOURCE, message: "Weather readings are not available right now" };
    }

    const missing = Object.entries(core).filter(([, c]) => !c).map(([name]) => name);
    const feed: Feed<LiveWeather> = {
      ...freshness(measured.length ? measured : others),
      source: SOURCE,
      data: {
        stations: Object.fromEntries(stations.map((s) => [s.id, stationWeather(s, core, areas?.data.areas)])),
        // Wet gauges only. A dry station still reads rainMm 0, which is different from no reading.
        rain: (core.rain?.data ?? []).filter((g) => g.value > 0).map((g) => ({ lat: g.lat, lng: g.lng, mm: g.value })),
        city: {
          tempMin: day?.data.tempMin, tempMax: day?.data.tempMax, outlook: day?.data.text,
          psi: city.psi?.data, pm25: city.pm25?.data, uv: city.uv?.data,
        },
      },
    };
    if (missing.length) feed.message = `No current reading: ${missing.join(", ")}`;
    return feed;
  }

  return {
    read,
    settled: async () => void (await Promise.all(Object.values(feeds).map((f) => f.settled()))),
  };
}

function stationWeather(
  at: Point,
  core: Partial<Record<"temperature" | "humidity" | "rain", { data: Sensor[] }>> & { "heat stress"?: { data: HeatSensor[] } },
  areas: Area[] = [],
): StationWeather {
  const out: StationWeather = {};
  const temp = interpolate(at, core.temperature?.data ?? []);
  const humidity = interpolate(at, core.humidity?.data ?? []);
  const heat = nearest(at, core["heat stress"]?.data ?? [], MAX_SENSOR_KM, 1)[0]?.point;
  const gauge = nearest(at, core.rain?.data ?? [], MAX_GAUGE_KM, 1)[0]?.point;
  const area = nearest(at, areas, MAX_SENSOR_KM, 1)[0]?.point;
  if (temp !== undefined) out.tempC = Math.round(temp * 10) / 10;
  if (humidity !== undefined) out.humidity = Math.round(humidity);
  if (heat) out.wbgtC = heat.value;
  if (heat?.heat) out.heat = heat.heat;
  if (gauge) out.rainMm = gauge.value;
  if (area) out.forecast = area.forecast;
  return out;
}
