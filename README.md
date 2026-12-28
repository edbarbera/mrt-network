<div align="center">

<img src="public/icon.svg" width="72" height="72" alt="">

# Alight

**Singapore's MRT and LRT on one living map.**

### [Open the live map →](https://mrt-network.vercel.app)

<a href="https://mrt-network.vercel.app"><img src="docs/media/loop.png" alt="Alight showing the whole network as a diagram built around the Circle Line"></a>

</div>

## One network, four shapes

The map bends to the question you have, and each shape morphs into the next.

| **Loop**: a diagram built on the Circle Line ring | **Island**: true positions, real track, coastline, rain |
|---|---|
| ![Loop view](docs/media/loop.png) | ![Island view](docs/media/island.png) |
| **Minutes**: distance is travel time from any station | **Depth**: turn the island over and see what runs under it |
| ![Minutes view](docs/media/minutes.png) | ![Depth view](docs/media/depth.png) |

## What else is in it

- **Station pages** with name origins, sights and food, exits, next trains and last trains
- **Trip planner** that knows the weather at the other end, finds the last departure that still makes every change, and sounds one stop before yours
- **Which exit to take**: search for a place, and the trip ends with the exit for it
- **Station maps** for every open station: exits, platforms, the streets above and what is on each floor
- **Step inside in 3D**: any open station, through [Satvik Sinha's model of the network](https://github.com/satviksinha/sg-mrt)
- **Live feeds** for train disruptions, station crowding, lift outages and weather
- **Years**: watch the network grow from 1987 to the 2040s
- **Stamp album**: every station is a stamp, and visiting cancels it
- **Daily puzzle**, and a sound mode that plays the timetable

| Station page | Stamp album |
|---|---|
| ![Toa Payoh station page](docs/media/station.png) | ![Stamp album](docs/media/album.png) |

<p align="center">
  <img src="docs/media/phone-station.png" width="260" alt="Bishan station page on a phone">
  &nbsp;&nbsp;
  <img src="docs/media/phone-plan.png" width="260" alt="Trip planner on a phone">
</p>

Moving trains are drawn from LTA's published timetable. They are not tracked positions.

## Run it locally

Needs [Node.js](https://nodejs.org) and [pnpm](https://pnpm.io).

```bash
git clone https://github.com/edbarbera/mrt-network.git
cd mrt-network
pnpm install
cp .env.example .env    # optional
pnpm dev                # http://localhost:3000
```

### API keys

The map works without any key. Disruptions, crowding and lift outages need a free
[LTA DataMall](https://datamall.lta.gov.sg) key in `LTA_ACCOUNT_KEY`; until then the site says those feeds are not connected.
A free [data.gov.sg](https://data.gov.sg) key in `DATA_GOV_SG_API_KEY` raises the weather rate limit.

## How it fits together

Built with Next.js, React and TypeScript, with the map drawn by its own engine.

| Path | What lives there |
|---|---|
| `src/cities/<city>/` | A city: plain JSON plus one diagram file. [docs/DATA.md](docs/DATA.md) is the contract |
| `src/engine/` | The map. Every view is a set of arrays of the same shape, so any view can morph into any other |
| `src/lib/` | Graph, routes, clocks, last trains, simulated trains |
| `src/live/` | Reads and caches public feeds on the server. See [docs/LIVE.md](docs/LIVE.md) |
| `src/stamps/` | Draws the stamps |

`pnpm test`, `pnpm typecheck` and `pnpm build` check a change. With the app running:

| Script | Does |
|---|---|
| `node scripts/drive.mjs` | Drives the main flows in Chrome |
| `node scripts/drive-times.mjs` | Fakes the clock to check last trains, New Year's Eve and a noon opening |
| `node scripts/shot.mjs name=/sg/bishan@390x844~night` | Takes screenshots |
| `node scripts/labels.mjs` | Counts names that touch each other, a dot or a track |
| `node scripts/share.mjs` | Redraws the share image |
| `node scripts/build-exits.mjs` | Fetches what each exit leads to again |
| `node scripts/build-station-plans.mjs` | Draws the station maps again |
| `node scripts/build-timetable.mjs` | Fetches LTA's timetable again (needs `LTA_ACCOUNT_KEY`) |

## Add your city

Add its folder under `src/cities/`, register it in `src/cities/index.ts`, and add a reader to
`src/app/api/live/[city]/route.ts`. Diagram positions are optional per station; anything not placed by hand is positioned from
geography.

Issues and pull requests are welcome.

## Data credits

- Track, coastline and parks © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL
- Train timetable, disruptions, crowding and lift outages contain information from [LTA DataMall](https://datamall.lta.gov.sg), under the [Singapore Open Data Licence version 1.0](https://datamall.lta.gov.sg/content/datamall/en/SingaporeOpenDataLicence.html)
- Exits, Chinese station names and weather contain information from data.gov.sg, under the [Open Data Licence](https://data.gov.sg/open-data-licence)
- What each exit leads to from [sg-mrt](https://github.com/satviksinha/sg-mrt) by Satvik Sinha, [MIT](docs/LICENSE-sg-mrt.txt)
- Dates and Tamil names from Wikipedia, CC BY-SA

The 3D model is [Singapore's MRT in 3D](https://sg-mrt-3d.vercel.app) by [Satvik Sinha](https://github.com/satviksinha), MIT.
Alight frames the author's own site. The station maps also use that project's research on platforms and floors
([licence](docs/LICENSE-sg-mrt.txt)). Mistakes in either are best reported
[to that project](https://github.com/satviksinha/sg-mrt/issues/new/choose).

The site's [about page](https://mrt-network.vercel.app/sg/about) gives the dated attribution.

## Licence

Code is [MIT](LICENSE). The data keeps the licences listed above.

Alight is an independent project, not affiliated with LTA, SMRT or SBS Transit.
