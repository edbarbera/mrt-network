#!/usr/bin/env node
// Builds src/cities/sg/plans/<station>.json: the street plan and list of floors behind each station map. Contract: docs/DATA.md
//
//   node scripts/build-station-plans.mjs [cache-folder]     about 20 s; a cache folder keeps the downloads for the next run
//
// Sources: streets, buildings and step-free entrances from OpenStreetMap (ODbL). Platforms (ODbL, from OpenStreetMap)
// and floors (MIT) from github.com/satviksinha/sg-mrt. Exits are the ones already in stations.json, from LTA.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const CITY = path.join(ROOT, 'src/cities/sg'), OUT = path.join(CITY, 'plans')
const CACHE = process.argv[2]
const MODEL = 'https://raw.githubusercontent.com/satviksinha/sg-mrt/97bf5b208d896eee6af77454725cc53af0224066/data/'
const OVERPASS = 'https://overpass-api.de/api/interpreter'
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const stations = readJson(path.join(CITY, 'stations.json')).filter((s) => s.stops.some((x) => x.opened))
const lines = readJson(path.join(CITY, 'lines.json')), shapes = readJson(path.join(CITY, 'shapes.json'))

async function get(name, url, init) {
  const file = CACHE && path.join(CACHE, name)
  if (file && fs.existsSync(file)) return readJson(file)
  for (let t = 1; ; t++) {
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(110_000) }), text = await r.text()
      if (!r.ok) throw new Error(`${r.status} from ${url}`)
      const json = JSON.parse(text)
      if (file) { fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(file, text) }
      return json
    } catch (e) { if (t === 6) throw e; await new Promise((r) => setTimeout(r, 6000 * t)) }
  }
}

// ---------------------------------------------------------------- the ground each map covers

const KX = 111320 * Math.cos((1.3521 * Math.PI) / 180), KY = 110574
const frames = stations.map((s) => {
  const p = [s, ...s.exits], la = p.map((x) => x.lat), lo = p.map((x) => x.lng)
  const lat = (Math.min(...la) + Math.max(...la)) / 2, lng = (Math.min(...lo) + Math.max(...lo)) / 2
  const reach = Math.max((Math.max(...la) - Math.min(...la)) * KY, (Math.max(...lo) - Math.min(...lo)) * KX) / 2
  const half = Math.round(Math.max(150, reach + 80))
  return { s, half, xy: (q) => [(q.lng ?? q.lon) * KX - lng * KX, lat * KY - q.lat * KY], box: [lat - half / KY, lng - half / KX, lat + half / KY, lng + half / KX].map((x) => x.toFixed(5)).join(',') }
})

const groups = []
for (let i = 0; i < frames.length; i += 12) groups.push(frames.slice(i, i + 12))
const osm = new Map()
let turn = 0
// Two calls at a time is what the public server allows.
await Promise.all([0, 1].map(async () => {
  while (turn < groups.length) {
    const i = turn++
    const q = `[out:json][timeout:90];(${groups[i].map(({ box: b }) => `way[highway~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|pedestrian)(_link)?$"](${b});wr[building](${b});way[railway~"^(subway|light_rail)$"](${b});node[railway=subway_entrance](${b});wr[natural=water](${b});`).join('')});out tags geom;`
    const { elements } = await get(`osm-${i}.json`, OVERPASS, { method: 'POST', headers: { 'user-agent': 'station-plan-builder' }, body: new URLSearchParams({ data: q }) })
    for (const e of elements) osm.set(e.type + e.id, e)
  }
}))
const network = await get('network.json', MODEL + 'network.json')
const facts = await Promise.all(['NS', 'EW', 'NE', 'CC', 'DT', 'TE', 'LRT'].map((l) => get(`facts-${l}.json`, `${MODEL}facts/${l}.json`)))

// ---------------------------------------------------------------- geometry

const area = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0)) / 2
function simplify(p, tol) {
  if (p.length < 3) return p
  const [a, b] = [p[0], p[p.length - 1]], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy)
  let far = 0, at = 0
  for (let i = 1; i < p.length - 1; i++) { const d = len ? Math.abs((p[i][0] - a[0]) * dy - (p[i][1] - a[1]) * dx) / len : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]); if (d > far) { far = d; at = i } }
  return far <= tol ? [a, b] : [...simplify(p.slice(0, at + 1), tol).slice(0, -1), ...simplify(p.slice(at), tol)]
}
const near = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }
const toLine = (p, l) => { let d = Infinity; for (let i = 1; i < l.length; i++) d = Math.min(d, near(p, l[i - 1], l[i])); return d }
const draw = (p, close) => { const r = p.map((q) => q.map(Math.round)); let o = `M${r[0].join(' ')}`; for (let i = 1; i < r.length; i++) { const dx = r[i][0] - r[i - 1][0], dy = r[i][1] - r[i - 1][1]; if (dx || dy) o += `l${dx} ${dy}` } return o + (close ? 'z' : '') }
/** The pieces of a line that come inside the map, with one point to spare at each end. */
function pieces(p, half) {
  const inside = (a, b) => Math.min(a[0], b[0]) < half && Math.max(a[0], b[0]) > -half && Math.min(a[1], b[1]) < half && Math.max(a[1], b[1]) > -half
  const out = []; let cur = null
  for (let i = 1; i < p.length; i++) { if (inside(p[i - 1], p[i])) (cur ??= [p[i - 1]]).push(p[i]); else if (cur) { out.push(cur); cur = null } }
  if (cur) out.push(cur)
  return out
}
/** Outer rings, joined up where a relation splits one between several ways. */
function rings(e) {
  if (e.type === 'way') return [e.geometry]
  const open = (e.members ?? []).filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => m.geometry.slice()), out = []
  const same = (a, b) => a.lat === b.lat && a.lon === b.lon
  while (open.length) {
    const r = open.shift()
    for (let grew = true; grew && !same(r[0], r[r.length - 1]);) {
      grew = false
      for (let i = 0; i < open.length; i++) {
        const w = open[i], end = r[r.length - 1]
        if (same(w[0], end)) r.push(...w.slice(1)); else if (same(w[w.length - 1], end)) r.push(...w.reverse().slice(1)); else continue
        open.splice(i, 1); grew = true; break
      }
    }
    out.push(r)
  }
  return out
}

// ---------------------------------------------------------------- floors

const LINE = { NS: 'NSL', EW: 'EWL', NE: 'NEL', CC: 'CCL', DT: 'DTL', TE: 'TEL', BP: 'BPL', SK: 'SKL', PG: 'PGL' }
const NAMED = [['North South', 'NSL'], ['East West', 'EWL'], ['North East', 'NEL'], ['Circle', 'CCL'], ['Downtown', 'DTL'], ['Thomson', 'TEL']]
// Where the source reads awkwardly once shortened.
const FLOORS = {
  'bukit-panjang': [['L2', ['BPL platforms 1 and 2', 'Link bridge']], ['M', ['BPL gates, link to Hillion Mall and the DTL']], ['L1', ['Street']], ['B2', ['DTL ticket hall']], ['B3', ['Platforms A and B, DTL towards Sungei Bedok']]],
  'changi-airport': [['L1', ['Terminal arrival halls']], ['M', ['Glass link bridge between terminals']], ['P', ['Platforms, with gates at each end']]],
  'gul-circle': [['L4', ['Platform B, EWL towards Tuas Link']], ['L3', ['Platform A, EWL towards Pasir Ris']], ['L2', ['Ticket hall, overhead bridge']], ['L1', ['Street']]],
  'marina-bay': [['L1', ['Street']], ['B1', ['NSL ticket hall', 'TEL ticket hall', 'Platform C, CCL via Bayfront', 'Platform D, CCL via HarbourFront']], ['B2', ['Platform A, NSL towards Jurong East', 'Platform B, NSL towards Marina South Pier', 'CCL ticket hall']], ['B3', ['Link between NSL, CCL and TEL']], ['B4', ['Platform E, TEL towards Sungei Bedok']], ['B5', ['Platform F, TEL towards Woodlands North']]],
  'raffles-place': [['L1', ['Street, Raffles Place Park']], ['B1', ['Shops and links to towers']], ['B2', ['Ticket hall']], ['B3', ['Platforms A and B']], ['B4', ['Platforms C and D']]],
  'city-hall': [['L1', ['Street']], ['B1', ['Ticket hall']], ['B2', ['Platform A, NSL towards Jurong East', 'Platform B, EWL towards Tuas Link']], ['B3', ['Platform C, NSL towards Marina South Pier', 'Platform D, EWL towards Pasir Ris']]],
}
function floors(id) {
  if (FLOORS[id]) return FLOORS[id].map(([level, has]) => ({ level, has }))
  const all = facts.map((f) => f[id]).filter(Boolean).map((v) => v.levels)
  const best = all.sort((a, b) => b.length - a.length || b.map((x) => x.what).join().length - a.map((x) => x.what).join().length)[0] ?? []
  const deep = best.some((x) => /^B\d/.test(x.id))
  const rank = (l) => { const m = l.match(/^([LB])(\d)(M?)/); return m ? (m[1] === 'L' ? +m[2] : 1 - m[2]) - (m[3] ? 0.5 : 0) : l === 'BM' ? (id === 'outram-park' ? -2.5 : -0.5) : deep ? 0.5 : 1.5 }
  return best.map((x) => {
    const has = x.what.split(/;\s*(?![^(]*\))/).map((p) => {
      const m = p.trim().match(/^(?:\w{2,3}L? )?Platform ([A-Z]\d?)\s*\((.*)\)$/)
      if (m) {
        const line = NAMED.find(([n]) => m[2].includes(n))?.[1], to = m[2].match(/towards ([^,;)]+)/)?.[1], via = m[2].match(/via ([^,;)]+)/)?.[1]
        return `Platform ${m[1]}, ${line} ${to ? `towards ${to.trim()}` : via ? `via ${via.trim()}` : 'arrivals only'}`
      }
      let t = p; for (let was; was !== t;) { was = t; t = t.replace(/\s*\([^()]*\)/g, '') }
      t = t.replace(/[\s,]+$/, '').trim()
      t = t.replace(/\b[Tt]icket concourses\b/g, 'ticket halls').replace(/\b(?:[Tt]icket )?[Cc]oncourse\b/g, 'ticket hall').replace(/^street (level|entrances|exits)|^entrance (pavilions|canopies)/i, 'Street').replace(/\bSubway\b/, 'underpass').replace(/^underpass/, 'Underpass').replace(/\bBicycle Park\b/, 'Bicycle park').replace(/\bOverhead Bridge\b/, 'Overhead bridge').replace(/\bLinkway\b/, 'link').replace(/^link$/, 'Link')
      return t && !/^(staff|plant|intermediate|service level|commercial|transfer level|lift lobby)/i.test(t) ? t[0].toUpperCase() + t.slice(1) : ''
    }).filter(Boolean)
    return { level: x.id.replace(/ \(.*\)$/, '').replace('Mezzanine', 'M'), has: [...new Set(has)] }
  }).reduce((out, f) => { const same = out.find((x) => x.level === f.level); if (same) same.has = [...new Set([...same.has, ...f.has])]; else out.push(f); return out }, [])
    .filter((f) => f.has.length).sort((a, b) => rank(b.level) - rank(a.level))
}

// ---------------------------------------------------------------- one map

const [LON0, LAT0] = network.meta.axes ? [103.8198, 1.3521] : []
const SIZE = { motorway: 'big', trunk: 'big', primary: 'big', secondary: 'mid', tertiary: 'mid' }
const elements = [...osm.values()]

function plan({ s, half, xy }) {
  const mine = network.stations[s.id], hit = (p) => p.some(([x, y]) => Math.abs(x) < half && Math.abs(y) < half)
  const road = { big: '', mid: '', small: '' }, named = new Map(), blocks = []
  let buildings = '', water = '', shell = ''
  const tracks = {}
  const local = Object.entries(shapes).map(([k, l]) => [k.split(':')[0], l.map(([lng, lat]) => xy({ lng, lat }))]).filter(([k, l]) => lines.find((x) => x.id === k)?.opened && toLine([0, 0], l) < half * 2)
  const byLine = Map.groupBy(local, ([k]) => k)
  for (const [k, l] of byLine) byLine.set(k, l.map(([, p]) => p))
  for (const e of elements) {
    const t = e.tags ?? {}
    if (e.type === 'node') continue
    if (t.highway) {
      if (t.tunnel === 'yes' || t.indoor === 'yes' || t.area === 'yes') continue
      const kind = t.highway.replace('_link', ''), size = SIZE[kind] ?? 'small'
      for (const p of pieces(e.geometry.map(xy), half)) {
        const q = simplify(p, 1)
        road[size] += draw(q)
        if (t.name && !/_link/.test(t.highway)) { const n = named.get(t.name) ?? { rank: size === 'big' ? 0 : size === 'mid' ? 1 : 2, runs: [] }; n.runs.push(q); named.set(t.name, n) }
      }
    } else if (t.railway === 'subway' || t.railway === 'light_rail') {
      if (t.service) continue
      for (const p of pieces(e.geometry.map(xy), half)) {
        const best = [...byLine].map(([k, ls]) => [k, p.reduce((d, q) => d + Math.min(...ls.map((l) => toLine(q, l))), 0) / p.length]).sort((a, b) => a[1] - b[1])[0]
        if (best && best[1] < 30) tracks[best[0]] = (tracks[best[0]] ?? '') + draw(simplify(p, 1))
      }
    } else if (t.building || t.natural) {
      if (t.building && (t.location === 'underground' || t.building === 'roof')) continue
      for (const g of rings(e)) {
        const p = g.map(xy), a = area(p)
        if (!hit(p) || a < 50) continue
        const d = draw(simplify(p, 1), true)
        if (t.natural) water += d
        else if (t.building === 'train_station') shell += d
        else { buildings += d; if (t.name && !/^\d|^(blk|block)\b|mscp|car ?park|substation/i.test(t.name)) blocks.push({ name: t.name, a, p }) }
      }
    }
  }

  // The LRT's track is not mapped the same way, so it falls back on the shape the big map uses.
  for (const [k, ls] of byLine) if (!tracks[k] && s.stops.some((x) => x.line === k && x.opened)) tracks[k] = ls.flatMap((l) => pieces(l, half)).map((l) => draw(l)).join('')

  // Platforms on top of each other, or shared by two lines, are drawn once in both colours.
  const slabs = []
  const lineOf = (pathId) => LINE[network.lines[pathId]?.line ?? ''] ?? LINE[{ CG: 'EW', CE: 'CC', BPL: 'BP', SE: 'SK', SW: 'SK', PE: 'PG', PW: 'PG' }[pathId] ?? pathId]
  for (const p of mine.platforms) {
    const [x, y] = xy({ lng: LON0 + p.x / KX, lat: LAT0 - p.z / KY }), l = [lineOf(p.path), ...(p.shared ?? []).map(([q]) => lineOf(q))]
    const on = slabs.find((q) => Math.hypot(q.x - x, q.y - y) < 5)
    if (on) on.lines = [...new Set([...on.lines, ...l])]
    else slabs.push({ x: Math.round(x), y: Math.round(y), turn: Math.round((p.yaw * 180) / Math.PI), long: p.length, wide: p.width, lines: [...new Set(l)] })
  }

  // Everything with words on it keeps clear of everything else. Sizes are shares of the map, so it reads the same at any scale.
  const u = (half * 2) / 38, taken = []
  const free = (cs) => cs.every(([x, y, r]) => Math.abs(x) < half - r && Math.abs(y) < half - r && taken.every(([a, b, q]) => Math.hypot(a - x, b - y) > r + q))
  const words = (x, y, w, a = 0, r = 0.62 * u) => { const n = Math.max(1, Math.ceil(w / r)), c = Math.cos(a), k = Math.sin(a); return Array.from({ length: n + 1 }, (_, i) => { const d = (i / n - 0.5) * Math.max(0, w - r); return [x + d * c, y + d * k, r] }) }
  // The corner where StationMap draws the scale.
  const bar = [50, 100, 200].findLast((m) => m <= half * 0.6) ?? 50
  taken.push(...words(half - u - bar / 2, half - 1.3 * u, bar + u))
  const gates = elements.filter((e) => e.type === 'node' && e.tags?.railway === 'subway_entrance').map((e) => ({ at: xy(e), t: e.tags }))
  const seen = new Set()
  const exits = s.exits.filter((e) => !seen.has(e.code) && seen.add(e.code)).map((e) => {
    const [x, y] = xy(e), code = e.code.replace(/^LRT /, '')
    const g = gates.filter((q) => q.t.ref === code && Math.hypot(q.at[0] - x, q.at[1] - y) < 60).sort((a, b) => Math.hypot(a.at[0] - x, a.at[1] - y) - Math.hypot(b.at[0] - x, b.at[1] - y))[0]?.t.wheelchair
    return { code: e.code, x, y, bx: x, by: y, ...(g === 'yes' ? { stepFree: true } : g === 'no' ? { stepFree: false } : {}) }
  })
  const R = 1.12 * u
  for (let k = 0; k < 200; k++) for (let i = 0; i < exits.length; i++) for (let j = 0; j < i; j++) {
    const a = exits[i], b = exits[j], d = Math.hypot(a.bx - b.bx, a.by - b.by), want = 2 * R
    if (d >= want) continue
    const nx = d ? (a.bx - b.bx) / d : 1, ny = d ? (a.by - b.by) / d : 0, m = (want - d) / 2 + 0.05
    a.bx += nx * m; a.by += ny * m; b.bx -= nx * m; b.by -= ny * m
  }
  for (const e of exits) taken.push([e.bx, e.by, R])

  const labels = [], stops = s.stops.filter((x) => x.opened)
  for (const st of stops) {
    const on = slabs.filter((q) => q.lines.includes(st.line) || (st.line === 'CGL' && q.lines.includes('EWL'))), w = st.code.length * 0.62 * u + 0.6 * u
    let put
    for (const off of [0, 1.8, -1.8, 3.4, -3.4]) for (const f of [0, 0.2, -0.2, 0.35, -0.35, 0.48, -0.48]) { for (const q of on) { const a = (q.turn * Math.PI) / 180, x = q.x + Math.cos(a) * q.long * f - Math.sin(a) * off * u, y = q.y + Math.sin(a) * q.long * f + Math.cos(a) * off * u, c = words(x, y, w, 0, 0.8 * u); if (!put && free(c)) { put = { kind: 'stop', text: [st.code], line: st.line, x, y }; taken.push(...c) } } }
    if (put) labels.push(put)
  }
  const roads = [...named].sort((a, b) => a[1].rank - b[1].rank || b[1].runs.flat().length - a[1].runs.flat().length)
  const street = (from, to) => {
    for (const [name, n] of roads.filter(([, r]) => r.rank >= from && r.rank <= to)) {
      const text = name.replace(/\bAvenue\b/, 'Ave').replace(/\bRoad\b/, 'Rd').replace(/\bStreet\b/, 'St').replace(/\bDrive\b/, 'Dr').replace(/\bBoulevard\b/, 'Blvd').replace(/\bCrescent\b/, 'Cres'), w = text.length * 0.5 * u
      const segs = n.runs.flatMap((r) => r.slice(1).map((b, i) => [r[i], b])).map(([a, b]) => { const c = (v) => Math.max(-half, Math.min(half, v)); return [[c(a[0]), c(a[1])], [c(b[0]), c(b[1])]] }).map(([a, b]) => ({ a, b, l: Math.hypot(b[0] - a[0], b[1] - a[1]) })).filter((x) => x.l > w * 0.55).sort((p, q) => q.l - p.l)
      find: for (const { a, b } of segs.slice(0, 12)) for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f; let t = Math.atan2(b[1] - a[1], b[0] - a[0])
        if (t > Math.PI / 2) t -= Math.PI; if (t <= -Math.PI / 2) t += Math.PI
        const c = words(x, y, w, t)
        if (free(c)) { taken.push(...c); labels.push({ kind: 'road', text: [text], x, y, turn: Math.round((t * 180) / Math.PI) }); break find }
      }
    }
  }
  street(0, 1)
  const told = new Set()
  for (const b of blocks.sort((p, q) => q.a - p.a)) {
    if (labels.filter((l) => l.kind === 'place').length >= 14 || told.has(b.name) || b.name.length > 34) continue
    const xs = b.p.map((q) => q[0]), ys = b.p.map((q) => q[1]), x = (Math.max(-half, Math.min(...xs)) + Math.min(half, Math.max(...xs))) / 2, y = (Math.max(-half, Math.min(...ys)) + Math.min(half, Math.max(...ys))) / 2
    const parts = b.name.split(' '), text = []
    for (const p of parts) { const last = text[text.length - 1]; if (last && (last + ' ' + p).length <= 13) text[text.length - 1] = last + ' ' + p; else text.push(p) }
    if (text.length > 3) continue
    const spots = [[0, 0], [0, 1.4], [0, -1.4], [2, 0], [-2, 0]].map(([i, j]) => [x + i * u, y + j * u])
    for (const [px, py] of spots) {
      const c = text.flatMap((t, i) => words(px, py + (i - (text.length - 1) / 2) * 1.12 * u, t.length * 0.5 * u))
      if (!free(c)) continue
      taken.push(...c); told.add(b.name); labels.push({ kind: 'place', text, x: px, y: py }); break
    }
  }
  street(2, 2)
  const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 10) / 10 : v]))
  return {
    half, roads: road, buildings, shell, water, tracks, platforms: slabs.map(round),
    exits: exits.map(({ code, x, y, bx, by, stepFree }) => round({ code, x, y, ...(Math.hypot(bx - x, by - y) > 0.4 * u ? { bx, by } : {}), ...(stepFree === undefined ? {} : { stepFree }) })),
    labels: labels.map(round), floors: floors(s.id),
  }
}

fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true })
let total = 0, most = 0
for (const f of frames) {
  const text = JSON.stringify(plan(f)); total += text.length; most = Math.max(most, text.length)
  fs.writeFileSync(path.join(OUT, `${f.s.id}.json`), text + '\n')
}
console.log(`${frames.length} plans, ${(total / 1e6).toFixed(1)} MB, largest ${(most / 1e3).toFixed(0)} kB`)
