/** Every clock in the product runs on the city's own time, whatever the reader's device says. */
export type CityTime = { iso: string; minutes: number; weekday: number; hhmm: string; day: "weekday" | "sat" | "sun" };

const cache = new Map<string, Intl.DateTimeFormat>();
function parts(at: Date, tz: string) {
  let f = cache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    cache.set(tz, f);
  }
  const out: Record<string, string> = {};
  for (const p of f.formatToParts(at)) out[p.type] = p.value;
  return out;
}

export function cityTime(at: Date, tz: string): CityTime {
  const p = parts(at, tz);
  const iso = `${p.year}-${p.month}-${p.day}`;
  const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return {
    iso, weekday, hhmm: `${p.hour}:${p.minute}`,
    minutes: Number(p.hour) * 60 + Number(p.minute) + Number(p.second) / 60 + at.getMilliseconds() / 60000,
    day: weekday === 0 ? "sun" : weekday === 6 ? "sat" : "weekday",
  };
}

export type Sky = "day" | "dusk" | "night";
/** Near the equator the sun keeps office hours: up about 7, down about 7, all year. */
export function sky(minutes: number): Sky {
  if (minutes >= 400 && minutes < 430) return "dusk";
  if (minutes >= 430 && minutes < 1110) return "day";
  if (minutes >= 1110 && minutes < 1160) return "dusk";
  return "night";
}

export const isPeak = (t: CityTime) =>
  t.day === "weekday" && ((t.minutes >= 450 && t.minutes < 570) || (t.minutes >= 1050 && t.minutes < 1170));

/** "23:45" to minutes. Times after midnight belong to the service day before, so 00:12 is 1452. */
export function serviceMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h < 4 ? h + 24 : h) * 60 + m;
}
export const serviceNow = (t: CityTime) => (t.minutes < 240 ? t.minutes + 1440 : t.minutes);

export function daysUntil(iso: string, todayIso: string) {
  return Math.round((Date.parse(iso) - Date.parse(todayIso)) / 86400000);
}
export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" }) {
  if (/^\d{4}$/.test(iso)) return iso;
  return new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}
/** "26 December at 12 noon": when passengers are first let in. */
export function opening(iso: string, opensAt: Record<string, number>) {
  const m = opensAt[iso], day = formatDate(iso, { day: "numeric", month: "long" });
  return m === undefined ? day : `${day} at ${m === 720 ? "12 noon" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`}`;
}
