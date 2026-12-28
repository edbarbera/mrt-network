import type { Metadata } from "next";
import timetable from "@/cities/sg/timetable.json";
import { cities } from "@/cities";
import { MapSync } from "@/components/MapSync";
import { formatDate } from "@/lib/clock";
export const metadata: Metadata = { title: "What is live and what is not" };
export default async function About({ params }: { params: Promise<{ city: string }> }) {
  const { model } = cities[(await params).city];
  const rows: [string, string][] = [
    ["Weather, rain, heat stress, air quality", "Live. National Environment Agency readings through data.gov.sg, refreshed every few minutes and stamped with their time. A station shows the nearest sensors, not a sensor of its own."],
    ["Disruptions, crowding, lift outages", "Live from LTA DataMall when this site has a key for it. When it does not, the page says so instead of guessing."],
    ["Trains on the map", "Drawn where LTA's timetable says each train should be. They are not tracked: no public feed gives train positions in Singapore."],
    ["Next, first and last trains", "LTA's own timetable of every train, not live arrivals. Holiday extensions appear as notices until LTA adds them to the timetable."],
    ["Trip times", "Running times from LTA's timetable, plus half the usual gap between trains, and walking times between platforms measured by volunteers."],
    ["Fares", "The Public Transport Council's adult card table, applied to an estimated distance. The gate has the final word."],
    ["Depths", "Published figures where they exist. Every other underground station is drawn 18 m down."],
    ["Exits", "Positions from LTA. What each exit leads to is compiled from public lists, not surveyed, and shops and hoardings change. Follow the signs if they differ."],
    ...(model ? [["3D model", `Made by ${model.author}, not by this site, and shown from its own address. Tracks and exits follow map data. Many depths, passages and interiors are estimates, and its trains keep a made-up timetable.`] as [string, string]] : []),
    ["Station maps", "Drawn for this site. Streets, buildings and step-free marks come from OpenStreetMap and exits from LTA. Platforms and floors are researched, not surveyed, so positions can be a few metres out."],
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
        <p>No account and no tracking. Your album, streak and settings stay in this browser. Location is used only when you tap for it, and never leaves your device.{model && " The 3D model loads from its author\u2019s site, and only when you open it."}</p>
        <h2 className="h2" style={{ marginTop: 12 }}>Credits</h2>
        <p className="small">Track shapes, coastline and parks © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>, ODbL. Train times contain information from GTFSScheduleTrain accessed on {formatDate(timetable.accessed)} from <a href="https://datamall.lta.gov.sg" target="_blank" rel="noreferrer">LTA DataMall</a> which is made available under the terms of the <a href="https://datamall.lta.gov.sg/content/datamall/en/SingaporeOpenDataLicence.html" target="_blank" rel="noreferrer">Singapore Open Data Licence version 1.0</a>. Live disruptions, crowding and lift outages contain information from LTA DataMall under the same licence. Exits, Chinese station names and weather contain information from data.gov.sg under the <a href="https://data.gov.sg/open-data-licence" target="_blank" rel="noreferrer">Open Data Licence</a>. Dates and Tamil names from Wikipedia, CC BY-SA. What each exit leads to comes from <a href="https://github.com/satviksinha/sg-mrt" target="_blank" rel="noreferrer">sg-mrt</a> by Satvik Sinha, MIT licence.</p>
        {model && <p className="small"><a href={model.url} target="_blank" rel="noreferrer">{model.title}</a> is by <a href={model.home} target="_blank" rel="noreferrer">{model.author}</a>, <a href={model.repo} target="_blank" rel="noreferrer">open source</a> under the MIT licence, with map data © OpenStreetMap contributors, ODbL. The station maps here use its research on platforms and floors.</p>}
      </section>
    </>
  );
}
