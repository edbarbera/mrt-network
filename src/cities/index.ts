import type { Diagram } from "@/engine/diagram";
import type { Timetable } from "@/lib/timetable";
import type { Land, Line, LngLat, Ops, Station } from "@/lib/types";

/** Light facts about each city, safe to import anywhere. Heavy data loads per city, on demand. */
export type CityMeta = { id: string; name: string; country: string; timezone: string; langs: ("en" | "zh" | "ta" | "ms")[]; system: string; /** Trains keep Sunday hours on these days. */ holidays: string[]; /** Minute of the day passengers are first let in, for openings that do not start with the first train. */ opensAt: Record<string, number>; /** Extra minutes of service announced for a night, and the lines it leaves out. Only the drawn trains use it. */ lateNights: Record<string, { minutes: number; not: string[] }> };
export const cities: Record<string, CityMeta> = {
  sg: { id: "sg", name: "Singapore", country: "Singapore", timezone: "Asia/Singapore", langs: ["en", "zh", "ms", "ta"], system: "MRT and LRT",
    // Ministry of Manpower, public holidays for 2026 (remaining) and 2027.
    holidays: ["2026-12-25", "2027-01-01", "2027-02-06", "2027-02-07", "2027-02-08", "2027-03-10", "2027-03-26", "2027-05-01", "2027-05-17", "2027-05-20", "2027-08-09", "2027-10-28", "2027-12-25"],
    opensAt: { "2026-12-26": 720 },
    lateNights: { "2026-12-24": { minutes: 75, not: ["CGL", "BPL"] }, "2026-12-31": { minutes: 130, not: ["CGL", "BPL"] } } },
};
export type CityData = { lines: Line[]; stations: Station[]; shapes: Record<string, LngLat[]>; ops: Ops; timetable: Timetable; land: Land; diagram: Diagram };
export const loaders: Record<string, () => Promise<CityData>> = {
  sg: () => import("./sg/data").then((m) => m.data),
};
