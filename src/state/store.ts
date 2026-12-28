"use client";
import { useSyncExternalStore } from "react";
import type { View } from "@/engine/layouts";
import type { Live } from "@/lib/types";
import type { Route } from "@/lib/router";

export type Lang = "en" | "zh" | "ta" | "ms";
export type LayerKind = "none" | "heat" | "rain" | "crowd";
export type Marks = Map<string, { color: string; label?: string }>;

/** What the map is showing. Panels write here; the map listens. The URL decides which panel is open. */
export type AppState = {
  view: View; origin: string; layer: LayerKind; lang: Lang; sound: boolean; trains: boolean;
  selected?: string; focusLine?: string; route?: Route; live?: Live;
  /** Set by the Years panel to look at another date; undefined means today. */
  date?: string; showFuture: boolean;
  /** The puzzle paints stations and takes taps for itself. */
  marks?: Marks; onPick?: (id: string) => void; hideNames?: boolean;
  you?: { lat: number; lng: number };
  /** What covers the whole app: a station's map, or the 3D model at a station (the whole network when empty). */
  over?: { kind: "plan" | "model"; station: string };
  sheet: "peek" | "half" | "full";
  sky: "auto" | "day" | "dusk" | "night";
};
let state: AppState = { view: "loop", origin: "city-hall", layer: "none", lang: "en", sound: false, trains: true, showFuture: false, sheet: "half", sky: "auto" };
const server = state;
const subs = new Set<() => void>();

export const get = () => state;
export function set(next: Partial<AppState>) {
  state = { ...state, ...next };
  subs.forEach((f) => f());
}
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useApp<T>(pick: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => pick(state), () => pick(server));
}

/** Things worth remembering on this device. Never required: private windows just forget. */
export const memory = {
  read<T>(key: string, fallback: T): T {
    try { const v = localStorage.getItem(`alight:${key}`); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
  },
  write(key: string, value: unknown) { try { localStorage.setItem(`alight:${key}`, JSON.stringify(value)); } catch { /* full or blocked */ } },
};
