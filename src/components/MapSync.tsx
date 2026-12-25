"use client";
import { useEffect } from "react";
import { set, type AppState } from "@/state/store";

/** A page says what the map should show while it is open, and tidies up when it closes. */
export function MapSync(props: Partial<AppState>) {
  const key = JSON.stringify(props);
  useEffect(() => {
    const p = JSON.parse(key) as Partial<AppState>;
    set(p);
    return () => set(Object.fromEntries(Object.keys(p).filter((k) => k !== "view" && k !== "origin").map((k) => [k, k === "showFuture" ? false : undefined])));
  }, [key]);
  return null;
}
