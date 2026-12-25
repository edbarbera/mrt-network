"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { loaders, type CityData, type CityMeta } from "@/cities";
import { cityTime, type CityTime } from "@/lib/clock";
import { buildNetwork, networkDate, type Network } from "@/lib/network";

export type City = { meta: CityMeta; data?: CityData; network?: Network; /** the calendar date in the city */ today: string; /** the date to judge what is open by */ asOf: string };
const Ctx = createContext<City | null>(null);
export const useCity = () => useContext(Ctx)!;

export function CityProvider({ meta, children }: { meta: CityMeta; children: React.ReactNode }) {
  const [data, setData] = useState<CityData>();
  const [network, setNetwork] = useState<Network>();
  const now = useNow(meta.timezone, 30_000), today = now?.iso ?? "", asOf = now ? networkDate(now.iso, now.minutes, meta.opensAt) : "";
  useEffect(() => { let on = true; loaders[meta.id]().then((d) => { if (on) { setData(d); setNetwork(buildNetwork(d)); } }); return () => { on = false; }; }, [meta.id]);
  return <Ctx.Provider value={{ meta, data, network, today, asOf }}>{children}</Ctx.Provider>;
}

/** The city's clock. Undefined on the server and first paint, so static pages never disagree with the browser. */
export function useNow(tz: string, every = 1000): CityTime | undefined {
  const [t, setT] = useState<CityTime>();
  useEffect(() => {
    const tick = () => setT(cityTime(new Date(), tz));
    tick();
    const id = setInterval(tick, every);
    return () => clearInterval(id);
  }, [tz, every]);
  return t;
}
