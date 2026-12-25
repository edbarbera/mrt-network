import Link from "next/link";
import { cities } from "@/cities";
import { facts, future, lines, notices, stations, stories, timeline } from "@/cities/content";
import { MapSync } from "@/components/MapSync";
import { GoSearch } from "@/components/StationSearch";
import { Opening, PlacesForNow, Service, TodayFact, WeatherNow } from "@/components/today";
import { plate } from "@/engine/palette";

export default async function Today({ params }: { params: Promise<{ city: string }> }) {
  const { city } = await params, meta = cities[city];
  const all = stations(city), ls = lines(city);
  const name = Object.fromEntries(all.map((s) => [s.id, s.name]));
  const picks = stories(city).map((s) => ({ id: s.id, name: name[s.id], hook: s.hook, indoor: s.see.some((x) => x.indoor), eat: s.eat[0]?.name })).filter((s) => s.name);
  return (
    <>
      <MapSync />
      <h1 className="display">{meta.name}&rsquo;s trains, on one living map</h1>
      <p className="muted" style={{ margin: "10px 0 16px" }}>Bend it to your question: how far in minutes, what is the weather there, what is worth getting off for.</p>
      <GoSearch />
      <Opening items={future(city).filter((f) => f.date && /^\d{4}-\d{2}-\d{2}$/.test(f.date))} names={name} />
      <Service notices={notices(city)} names={name} />
      <WeatherNow names={name} />
      <PlacesForNow picks={picks} />
      <section className="section">
        <h2 className="h2">Lines</h2>
        <ul className="codes" style={{ gap: 6 }}>
          {ls.filter((l) => l.opened).map((l) => <li key={l.id}><Link className="code" style={{ ...plate(l.color), padding: "8px 10px", fontSize: ".8125rem", display: "block", textDecoration: "none" }} href={`/${city}/line/${l.id.toLowerCase()}`}>{l.name}</Link></li>)}
        </ul>
      </section>
      <TodayFact facts={facts(city)} timeline={timeline(city).map(({ date, title, body }) => ({ date, title, body }))} names={name} />
      <p className="small muted" style={{ marginTop: 28 }}>Independent project, not affiliated with LTA, SMRT or SBS Transit. <Link href={`/${city}/about`}>What is live, what is estimated, and where it comes from</Link>.</p>
    </>
  );
}
