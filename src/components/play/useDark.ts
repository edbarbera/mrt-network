"use client";
import { sky } from "@/lib/clock";
import { useCity, useNow } from "@/state/city";
import { useApp } from "@/state/store";

/** Whether the map is drawn on its night ground. Colours painted on the canvas cannot read CSS variables. */
export function useDark() {
  const { meta } = useCity();
  const choice = useApp((s) => s.sky), now = useNow(meta.timezone, 20_000);
  return (choice !== "auto" ? choice : now ? sky(now.minutes) : "day") === "night";
}
