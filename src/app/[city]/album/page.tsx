import type { Metadata } from "next";
import { Suspense } from "react";
import { stations, stories } from "@/cities/content";
import { Album } from "@/components/album/Album";

export const metadata: Metadata = {
  title: "Stamp album",
  description: "Every station is a stamp. Visit one to have it postmarked.",
};
export default async function Page({ params }: { params: Promise<{ city: string }> }) {
  const { city } = await params, name = Object.fromEntries(stations(city).map((s) => [s.id, s.name]));
  const picks = stories(city).map((s) => ({ id: s.id, name: name[s.id], hook: s.hook, indoor: s.see.some((x) => x.indoor) })).filter((s) => s.name);
  return <Suspense fallback={<h1 className="display">Stamp album</h1>}><Album picks={picks} /></Suspense>;
}
