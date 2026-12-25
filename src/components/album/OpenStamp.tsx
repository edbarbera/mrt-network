"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { collect, kmToStation, NEAR_KM, uncollect, type Postmark } from "@/lib/album";
import { formatDate } from "@/lib/clock";
import { codesOf, type Network } from "@/lib/network";
import type { Station } from "@/lib/types";
import { Stamp } from "@/stamps/Stamp";
import { useCity } from "@/state/city";
import { Codes } from "../Codes";
import { Icon } from "../icons";
import { download, stampPicture } from "./picture";
import css from "./album.module.css";

const away = (km: number) => (km < 1 ? `${Math.round(km * 100) * 10} m` : `${km < 20 ? km.toFixed(1) : Math.round(km)} km`);

export function OpenStamp({ station, network, today, mark, close }: { station: Station; network: Network; today: string; mark?: Postmark; close: () => void }) {
  const { meta, today: date } = useCity();
  const [said, setSaid] = useState(""), [asking, setAsking] = useState(false), [thump, setThump] = useState(false);
  const [removed, setRemoved] = useState<Postmark>(), [drawing, setDrawing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null), art = useRef<HTMLDivElement>(null), gone = useRef(false);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); gone.current = false; return () => { gone.current = true; }; }, []);
  const codes = codesOf(network, station, today);

  const stamp = (m: Postmark, words: string) => { collect(meta.id, station.id, m); setThump(true); setRemoved(undefined); setSaid(words); };
  const locate = () => {
    if (!navigator.geolocation) { setSaid("This browser cannot tell where you are."); return; }
    setAsking(true); setThump(false); setSaid("Checking where you are.");
    navigator.geolocation.getCurrentPosition((p) => {
      if (gone.current) return;
      setAsking(false);
      const d = kmToStation(station, { lat: p.coords.latitude, lng: p.coords.longitude });
      if (d <= NEAR_KM) stamp({ how: "near", date }, "Postmarked.");
      else setSaid(p.coords.accuracy > 1000 ? `Your device only knows its position to within ${away(p.coords.accuracy / 1000)}. Try again outdoors.` : `You are about ${away(d)} from ${station.name}. Come within 500 m and try again.`);
    }, (e) => {
      if (gone.current) return;
      setAsking(false);
      setSaid(e.code === 1 ? "Location is switched off for this site. You can allow it in the browser's settings." : "Could not get a position. Try again outdoors.");
    }, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 });
  };
  const picture = async () => {
    const svg = art.current?.querySelector("svg");
    if (!svg) return;
    setDrawing(true); setThump(false);
    try { download(await stampPicture(svg), `alight-${station.id}.png`); setSaid("Picture saved."); } catch { setSaid("This browser could not draw the picture."); }
    setDrawing(false);
  };
  const nearby = (
    <div>
      <button className={mark ? "btn" : "btn primary"} disabled={asking} onClick={locate}><Icon.pin />{asking ? "Checking" : "I am here now"}</button>
      <p className="small muted">Checks your location once, on this device, and gives you today's date if you are within 500 m.</p>
    </div>
  );
  return (
    <>
      <button className={css.back} onClick={close}><Icon.arrow />All stamps</button>
      <div ref={art} className={`${css.open} ${css.paper} ${thump && mark ? css.thump : ""}`}>
        <Stamp station={{ id: station.id, name: station.name, codes }} state={mark ? "cancelled" : "mint"} date={mark?.date} size={272} />
      </div>
      <div className={css.title}>
        <h1 className="display" ref={heading} tabIndex={-1}>{station.name}</h1>
        <div><Codes codes={codes} /></div>
      </div>

      {mark ? (
        <section className="section">
          <p>{mark.how === "near" ? `Postmarked ${formatDate(mark.date)}, near the station.` : "Postmarked on your word, so without a date."}</p>
          {mark.how === "before" && <div className={css.ways}>{nearby}</div>}
          <p><button className="linkish small" onClick={() => { setRemoved(mark); setThump(false); uncollect(meta.id, station.id); setSaid("Postmark taken off."); }}>Take the postmark off</button></p>
        </section>
      ) : (
        <section className="section">
          <h2 className="h2">Postmark this station</h2>
          <div className={css.ways}>
            {nearby}
            <div>
              <button className="btn" onClick={() => stamp({ how: "before" }, "Postmarked, without a date.")}>I have been here before</button>
              <p className="small muted">We take your word for it. The postmark carries no date.</p>
            </div>
          </div>
        </section>
      )}
      <p className="small" style={{ marginTop: 12 }}><span role="status" className={thump && mark ? "sr" : undefined}>{said}</span>{removed && !mark && <> <button className="linkish" onClick={() => stamp(removed, "Back where it was.")}>Put it back</button></>}</p>

      <div className={css.acts}>
        <button className="btn" disabled={drawing} onClick={picture}>Save as picture</button>
        <Link className="linkish" href={`/${meta.id}/${station.id}`} scroll={false}>Open the station</Link>
      </div>
    </>
  );
}
