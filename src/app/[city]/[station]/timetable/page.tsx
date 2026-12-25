import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cities } from "@/cities";
import { noticesAt, stations } from "@/cities/content";
import { MapSync } from "@/components/MapSync";
import { Timetable } from "@/components/Timetable";

type Props = { params: Promise<{ city: string; station: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(cities).flatMap((city) => stations(city).map((s) => ({ city, station: s.id })));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city, station } = await params, s = stations(city).find((x) => x.id === station);
  if (!s) return {};
  return { title: `${s.name} timetable`, description: `Every train from ${s.name} station, hour by hour, on weekdays, Saturdays and Sundays.`, alternates: { canonical: `/${city}/${station}/timetable` } };
}

export default async function TimetablePage({ params }: Props) {
  const { city, station } = await params, s = stations(city).find((x) => x.id === station);
  if (!s) notFound();
  const opens = s.stops.flatMap((x) => x.opened ?? []).sort()[0];
  return (
    <>
      <MapSync selected={s.id} />
      <p className="small" style={{ marginBottom: 10 }}><Link href={`/${city}/${s.id}`} scroll={false}>Back to {s.name}</Link></p>
      <h1 className="display" style={{ fontSize: "1.75rem" }}>{s.name} timetable</h1>
      <Timetable id={s.id} opens={opens} notices={noticesAt(city, s)} />
    </>
  );
}
