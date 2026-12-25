import type { Metadata } from "next";
import { MapSync } from "@/components/MapSync";
export const metadata: Metadata = { title: "What is live and what is not" };
export default function About() {
  const rows: [string, string][] = [
    ["Weather, rain, heat stress, air quality", "Live. National Environment Agency readings through data.gov.sg, refreshed every few minutes and stamped with their time. A station shows the nearest sensors, not a sensor of its own."],
    ["Disruptions, crowding, lift outages", "Live from LTA DataMall when this site has a key for it. When it does not, the page says so instead of guessing."],
    ["Trains on the map", "Estimated. Drawn from published headways and running times. No public feed gives train positions in Singapore."],
    ["First and last trains", "Published times from LTA and SBS Transit. Holiday extensions appear as notices and are not added to the times."],
    ["Trip times", "Estimated from running times, half the usual gap between trains, and walking times between platforms measured by volunteers."],
    ["Fares", "The Public Transport Council's adult card table, applied to an estimated distance. The gate has the final word."],
    ["Depths", "Published figures where they exist. Every other underground station is drawn 18 m down."],
    ["Station stories", "Written for this site from the sources listed on each page."],
  ];
  return (
    <>
      <MapSync />
      <h1 className="display">What is live, and what is not</h1>
      <p style={{ marginTop: 12 }}>Alight is an independent project. It is not affiliated with, or endorsed by, LTA, SMRT or SBS Transit. In an emergency or a disruption, follow station staff.</p>
      <ul className="rows" style={{ marginTop: 20 }}>{rows.map(([a, b]) => <li key={a}><h2 className="h2">{a}</h2><p className="small" style={{ marginTop: 3 }}>{b}</p></li>)}</ul>
      <section className="section">
        <h2 className="h2">Privacy</h2>
        <p>No account and no tracking. Your album, streak and settings stay in this browser. Location is used only when you tap for it, and never leaves your device.</p>
        <h2 className="h2" style={{ marginTop: 12 }}>Credits</h2>
        <p className="small">Track shapes, coastline and parks © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>, ODbL. Exits, Chinese station names and weather contain information from data.gov.sg under the <a href="https://data.gov.sg/open-data-licence" target="_blank" rel="noreferrer">Open Data Licence</a>. Dates and Tamil names from Wikipedia, CC BY-SA.</p>
      </section>
    </>
  );
}
