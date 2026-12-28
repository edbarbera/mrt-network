import Link from "next/link";
import { cities } from "@/cities";
import { facts, future, lines, notices, stations, timeline } from "@/cities/content";
import { Codes } from "@/components/Codes";
import { MapSync } from "@/components/MapSync";
import { ModelButton } from "@/components/Model";
import { GoSearch } from "@/components/StationSearch";
import { NoticeList, Opening, Service, TodayFact, WeatherNow } from "@/components/today";

export default async function Today({ params }: { params: Promise<{ city: string }> }) {
  const { city } = await params, meta = cities[city];
  const all = stations(city), ls = lines(city);
  const name = Object.fromEntries(all.map((s) => [s.id, s.name]));
  return (
    <>
      <MapSync />
      <h1 className="display" style={{ fontSize: "1.5rem", marginBottom: 14 }}>{meta.name}&rsquo;s trains, on one living map</h1>
      <GoSearch />
      <Service names={name} />
      <NoticeList items={notices(city)} />
      <Opening items={future(city).filter((f) => f.date && /^\d{4}-\d{2}-\d{2}$/.test(f.date))} names={name} />
      <WeatherNow names={name} />
      <section className="section">
        <h2 className="h2">Lines</h2>
        <ul className="lines">
          {ls.filter((l) => l.opened).map((l) => <li key={l.id}><Link href={`/${city}/line/${l.id.toLowerCase()}`}><Codes codes={[{ code: l.short, color: l.color }]} />{l.name}</Link></li>)}
        </ul>
      </section>
      {meta.model && (
        <section className="section">
          <h2 className="h2">Walk the network in 3D</h2>
          <p>Fly over the island, step into a station and ride a train, in a model by <a href={meta.model.home} target="_blank" rel="noreferrer">{meta.model.author}</a>. Every open station&rsquo;s page has a way in too.</p>
          <ModelButton>Open the 3D model</ModelButton>
        </section>
      )}
      <TodayFact facts={facts(city)} timeline={timeline(city).map(({ date, title, body }) => ({ date, title, body }))} names={name} />
      <p className="small muted" style={{ marginTop: 28 }}>Independent project, not affiliated with LTA, SMRT or SBS Transit. <Link href={`/${city}/about`}>What is live, what is estimated, and where it comes from</Link>.</p>
    </>
  );
}
