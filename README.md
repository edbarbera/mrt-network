<img src="public/icon.svg" width="56" height="56" alt="">

# Alight

Singapore's MRT and LRT on one living map. The same network bends to the question you have:

| View | What it shows |
|---|---|
| **Loop** | An original diagram built on the Circle Line, which became a closed ring of thirty stations in July 2026: one every 12 degrees |
| **Island** | True positions, real track, coastline, live rain |
| **Minutes** | Distance is travel time from any station |
| **Depth** | Turn the island over and see what runs under it |

Around the map: station pages with name origins, sights and food, exits and last trains; a trip planner that knows the weather at the
other end, the last departure that still makes every change, and sounds one stop before yours; the network by year from 1987 to the 2040s;
a stamp for every station; a daily puzzle; and a sound mode that plays the timetable.

## Run it

```bash
pnpm install
cp .env.example .env         # optional, see below
pnpm dev                     # http://localhost:3000
```

`pnpm test`, `pnpm typecheck`, `pnpm build`. With the app running, `node scripts/drive.mjs` drives the main flows in Chrome,
`node scripts/drive-times.mjs` checks awkward moments (last trains, New Year's Eve, a noon opening) by faking the clock,
`node scripts/shot.mjs name=/sg/bishan@390x844~night` takes screenshots, `node scripts/labels.mjs` counts
names that touch each other, a dot or a track, and `node scripts/share.mjs` redraws the share image.

`node scripts/build-timetable.mjs` fetches LTA's official timetable of every train again (it needs `LTA_ACCOUNT_KEY` in `.env`). Run it when a line
grows, and a few days before nights with special hours, such as New Year's Eve.

## Keys

Weather works without a key. Train disruptions, crowding and lift outages need a free [LTA DataMall](https://datamall.lta.gov.sg) key
in `LTA_ACCOUNT_KEY`. Until then the site says those feeds are not connected. Set `NEXT_PUBLIC_SITE_URL` in production.

## How it fits together

- `src/cities/<city>/` is a city: plain JSON plus one diagram file. `docs/DATA.md` is the contract.
- `src/engine/` draws the map. Every view is a set of arrays of the same shape, so any view can morph into any other.
- `src/lib/` is the reasoning: graph, routes, clocks, last trains, simulated trains.
- `src/live/` reads and caches public feeds on the server. `docs/LIVE.md` documents them.
- `src/stamps/` draws the stamps.

To add a city: add its folder, register it in `src/cities/index.ts`, and add a reader to `src/app/api/live/[city]/route.ts`. A diagram is optional
per station; anything not placed by hand is positioned from geography.

## Before a public launch

- Keep the LTA DataMall credit on `/sg/about`: the timetable licence requires it.
- Check the name "Alight" for trademarks.
- Track and coastline are from OpenStreetMap (ODbL) and need the credit shown on `/sg/about`.

Independent project, not affiliated with LTA, SMRT or SBS Transit.
