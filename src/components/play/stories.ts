"use client";
import { useEffect, useState } from "react";
import type { Story } from "@/lib/types";

/** Every story file of every city, fetched only when asked for. A city without any is fine. */
type Glob = { glob(pattern: string): Record<string, () => Promise<{ default: Story | Story[] }>> };
const files = (import.meta as unknown as Glob).glob("../../cities/*/stories/*.json");
const cache = new Map<string, Promise<Map<string, Story>>>();

function load(city: string) {
  let p = cache.get(city);
  if (!p) {
    p = Promise.all(Object.entries(files).filter(([k]) => k.includes(`/cities/${city}/`)).map(([, f]) => f().then((m) => m.default).catch(() => [])))
      .then((all) => new Map(all.flat().filter((s) => s?.id).map((s) => [s.id, s])));
    cache.set(city, p);
  }
  return p;
}

/** undefined while loading, null when nobody has written one. */
export function useStory(city: string, id: string | undefined, wanted: boolean): Story | null | undefined {
  const [got, setGot] = useState<{ id: string; story: Story | null }>();
  useEffect(() => {
    if (!wanted || !id) return;
    let on = true;
    load(city).then((m) => { if (on) setGot({ id, story: m.get(id) ?? null }); });
    return () => { on = false; };
  }, [city, id, wanted]);
  return got && got.id === id ? got.story : undefined;
}
