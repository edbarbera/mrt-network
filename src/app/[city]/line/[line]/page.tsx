import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cities } from "@/cities";
import { lines, stations } from "@/cities/content";
import { Codes } from "@/components/Codes";
import { MapSync } from "@/components/MapSync";
import { formatDate } from "@/lib/clock";

type Props = { params: Promise<{ city: string; line: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(cities).flatMap((city) => lines(city).map((l) => ({ city, line: l.id.toLowerCase() })));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { city, line } = await params, l = lines(city).find((x) => x.id.toLowerCase() === line);
  return l ? { title: l.name, description: `Every station on ${cities[city].name}'s ${l.name}, in order, with codes and interchanges.` } : {};
}
export default async function LinePage({ params }: Props) {
  const { city, line } = await params, ls = lines(city), l = ls.find((x) => x.id.toLowerCase() === line);
  if (!l) notFound();
  const st = new Map(stations(city).map((s) => [s.id, s]));
  const color = (id: string) => ls.find((x) => x.id === id)!.color;
  const count = new Set(l.branches.flat()).size;
  return (
    <>
      <MapSync focusLine={l.id} showFuture={!l.opened} />
      <h1 className="display">{l.name}</h1>
      <p className="muted" style={{ marginTop: 6 }}>{count} stations, run by {l.operator}. {l.opened ? `First trains ${formatDate(l.opened)}.` : `Planned from ${l.expected}.`}</p>
      {l.branches.map((b, i) => {
        const ids = b[0] === b[b.length - 1] ? b.slice(0, -1) : b;
        return (
          <section className="section" key={i}>
            {l.branches.length > 1 && <h2 className="h2">{b[0] === b[b.length - 1] ? "Loop" : "Branch"} from {st.get(b[0])!.name}</h2>}
            <ol>
              {ids.map((id, k) => {
                const s = st.get(id)!, own = s.stops.find((x) => x.line === l.id)!, others = s.stops.filter((x) => x.line !== l.id && x.opened);
                return (
                  <li key={id} style={{ display: "grid", gridTemplateColumns: "20px 1fr", gap: 12, minHeight: 40, alignItems: "center" }}>
                    <span aria-hidden style={{ alignSelf: "stretch", position: "relative" }}>
                      <i style={{ position: "absolute", left: 6, width: 8, top: k ? 0 : "50%", bottom: k < ids.length - 1 || ids.length < b.length ? 0 : "50%", background: l.color }} />
                      <i style={{ position: "absolute", left: others.length ? 1 : 7, top: "50%", width: others.length ? 18 : 6, height: others.length ? 18 : 6, marginTop: others.length ? -9 : -3, borderRadius: "50%", background: "var(--paper)", border: others.length ? "3px solid var(--ink)" : 0 }} />
                    </span>
                    <span className="row" style={{ alignItems: "center" }}><span><Link href={`/${city}/${id}`} scroll={false} style={{ fontWeight: 600 }}>{s.name}</Link>{!own.opened && l.opened && <span className="small muted">, not open yet</span>}</span><Codes codes={[own, ...others].map((x) => ({ code: x.code, color: color(x.line) }))} /></span>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </>
  );
}
