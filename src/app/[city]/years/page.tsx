import type { Metadata } from "next";
import { future, stations, timeline } from "@/cities/content";
import { Years } from "@/components/Years";
export const metadata: Metadata = { title: "The network by year", description: "Watch Singapore's MRT grow from five stations in 1987 to the lines planned for the 2040s." };
export default async function Page({ params }: { params: Promise<{ city: string }> }) {
  const { city } = await params;
  return <Years past={timeline(city)} future={future(city)} names={Object.fromEntries(stations(city).map((s) => [s.id, s.name]))} />;
}
