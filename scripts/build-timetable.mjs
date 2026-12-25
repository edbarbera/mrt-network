#!/usr/bin/env node
// Turns LTA's official train timetable (DataMall, GTFSScheduleTrain) into src/cities/sg/timetable.json, and refreshes the
// running times and train frequencies in ops.json from it. Needs `unzip`, and LTA_ACCOUNT_KEY in .env unless given a file.
//   node scripts/build-timetable.mjs [--file schedule.zip] [--date YYYY-MM-DD]
// Run it again when a line grows or before a night with special hours: LTA adds those dates only shortly beforehand.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DIR = path.join(ROOT, 'src/cities/sg')
const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined }
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date()), date = arg('date') ?? today
const load = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))
const fail = (m) => { console.error('FAIL', m); process.exit(1) }

async function download() {
  if (!process.env.LTA_ACCOUNT_KEY && fs.existsSync(path.join(ROOT, '.env'))) process.loadEnvFile(path.join(ROOT, '.env'))
  if (!process.env.LTA_ACCOUNT_KEY) fail('LTA_ACCOUNT_KEY is not set')
  const get = (url, headers) => fetch(url, { headers, signal: AbortSignal.timeout(60_000) }).then((r) => (r.ok ? r : fail(`LTA answered ${r.status}`)))
  const body = await (await get('https://datamall2.mytransport.sg/ltaodataservice/GTFSScheduleTrain', { AccountKey: process.env.LTA_ACCOUNT_KEY, accept: 'application/json' })).json()
  const row = body.value?.[0], link = row?.link ?? row?.Link
  if (!link) fail('no download link in the answer')
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gtfs-')), 'schedule.zip')
  fs.writeFileSync(file, Buffer.from(await (await get(link)).arrayBuffer()))
  return file
}
const zip = arg('file') ?? (await download())

const text = (name) => execFileSync('unzip', ['-p', zip, name], { maxBuffer: 1 << 28, encoding: 'utf8' }).replace(/^\uFEFF/, '')
function table(name) {
  const [head, ...rows] = text(name).split(/\r?\n/).filter(Boolean).map((l) => (l.includes('"') ? [...l.matchAll(/("([^"]*)"|[^,]*)(,|$)/g)].map((m) => m[2] ?? m[1]).slice(0, -1) : l.split(',')))
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])))
}
const iso = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`

// Stops and lines, in our own names.
const stations = load('stations.json'), byCode = new Map(stations.flatMap((s) => s.stops.map((x) => [x.code, { id: s.id, line: x.line }])))
const stop = new Map(table('stops.txt').map((s) => [s.stop_id, byCode.get(s.stop_code || s.stop_id)?.id]))
const PREFIX = { NSL: 'NSL', EWL: 'EWL', NEL: 'NEL', CCL: 'CCL', DTL: 'DTL', TEL: 'TEL', BP: 'BPL', SK: 'SKL', PG: 'PGL' }
const lineOf = (route) => (route.startsWith('EWL_CGL') ? 'CGL' : PREFIX[route.split('_')[0]]) ?? fail(`unknown route ${route}`)

// Which timetable runs on which day. The day flags are bent around holidays from week to week, so the name decides.
const KIND = { WD: 'weekday', WE: 'sat', PH: 'sun' }
const day = new Map(), coming = new Set()
for (const c of table('calendar.txt')) {
  const from = iso(c.start_date), to = iso(c.end_date)
  if (to < date) continue
  if (from === to) { day.set(c.service_id, from); continue }
  if (from > date) { coming.add(`${c.service_id} from ${from}`); continue }
  const kind = KIND[c.service_id.match(/^SERVICE_(WD|WE|PH)(_|$)/)?.[1]] ?? fail(`unknown service ${c.service_id}`)
  day.set(c.service_id, kind)
}

const trips = new Map()
for (const t of table('trips.txt')) if (day.has(t.service_id)) trips.set(t.trip_id, { line: lineOf(t.route_id), day: day.get(t.service_id), sign: t.trip_headsign, stops: [] })
const units = (hms) => { const [h, m, s] = hms.split(':').map(Number); return Math.round((h * 3600 + m * 60 + s) / 10) }
{
  const lines = text('stop_times.txt').split(/\r?\n/), head = lines[0].split(','), at = (n) => head.indexOf(n)
  const [T, A, D, S, Q] = ['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence'].map(at)
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(','), t = trips.get(c[T])
    if (t) t.stops.push([Number(c[Q]), stop.get(c[S]) ?? fail(`unknown stop ${c[S]}`), units(c[A]), units(c[D])])
  }
}

// Paths, running patterns and start times. All times are in units of ten seconds.
const ids = [], indexOf = new Map(), paths = [], pathAt = new Map(), runs = [], runAt = new Map(), days = {}
const index = (id) => { if (!indexOf.has(id)) indexOf.set(id, ids.push(id) - 1); return indexOf.get(id) }
const intern = (map, list, key, value) => { if (!map.has(key)) map.set(key, list.push(value) - 1); return map.get(key) }
const legs = new Map(), calls = new Map()
const add = (m, k, v) => { const a = m.get(k); a ? a.push(v) : m.set(k, [v]) }
const lines = load('lines.json'), track = new Set(lines.flatMap((l) => l.branches.flatMap((b) => b.slice(1).flatMap((id, i) => [`${l.id}:${b[i]}:${id}`, `${l.id}:${id}:${b[i]}`]))))
// A train or two before dawn skips stations. Nobody can plan on that hop, so it counts as two trains.
let skips = 0
const whole = [...trips.values()].flatMap((t) => {
  t.stops.sort((a, b) => a[0] - b[0])
  const parts = [[]]
  t.stops.forEach((s, i) => { if (i && !track.has(`${t.line}:${t.stops[i - 1][1]}:${s[1]}`)) { skips++; parts.push([]) } parts.at(-1).push(s) })
  return parts.map((stops) => ({ ...t, stops }))
})
for (const t of whole) {
  if (t.stops.length < 2) continue
  const way = t.stops.map((s) => s[1]), end = t.stops.length - 1, start = t.stops[0][3], turning = /clockwise/i.test(t.sign) ? t.sign : undefined
  const p = intern(pathAt, paths, `${t.line}|${way}|${turning ?? ''}`, { line: t.line, ...(turning && { sign: turning }), stops: way.map(index) })
  // Time from leaving one station to leaving the next; at the last, to arriving.
  const gaps = t.stops.slice(1).map((s, i) => (i + 1 === end ? s[2] : s[3]) - t.stops[i][3])
  if (gaps.some((g) => g <= 0)) fail(`time runs backwards on ${t.line} ${way}`)
  const r = intern(runAt, runs, `${p}|${gaps}`, [p, ...gaps])
  add((days[t.day] ??= new Map()), r, start)
  gaps.forEach((g, i) => add(legs, `${t.line}:${way[i]}:${way[i + 1]}`, g))
  if (t.day === 'weekday') t.stops.slice(0, -1).forEach((s, i) => add(calls, `${t.line}:${way[i]}:${way[i + 1]}`, s[3] / 6))
}
const packed = Object.fromEntries(Object.keys(days).sort().map((k) => [k, [...days[k]].sort((a, b) => a[0] - b[0]).map(([r, starts]) => { starts.sort((a, b) => a - b); return [r, ...starts.map((s, i) => (i ? s - starts[i - 1] : s))] })]))

const out = { source: 'GTFSScheduleTrain', accessed: today, from: date, stations: ids, paths, runs, days: packed }
fs.writeFileSync(path.join(DIR, 'timetable.json'), JSON.stringify(out) + '\n')

// Running times and frequencies follow from the same trips.
const mid = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] }, ops = load('ops.json')
const running = lines.filter((l) => l.opened), minutes = {}
for (const l of running) for (const b of l.branches) for (let i = 1; i < b.length; i++) {
  const there = `${l.id}:${b[i - 1]}:${b[i]}`, back = `${l.id}:${b[i]}:${b[i - 1]}`, seen = [...(legs.get(there) ?? []), ...(legs.get(back) ?? [])]
  if (!seen.length) fail(`no train runs ${there}`)
  minutes[there] = Math.round((mid(seen) / 6) * 100) / 100
}
const gapsIn = (line, a, b) => [...calls].filter(([k]) => k.startsWith(`${line}:`)).flatMap(([, t]) => { const s = t.filter((x) => x >= a && x < b).sort((x, y) => x - y); return s.slice(1).map((x, i) => x - s[i]) }).sort((x, y) => x - y)
const band = (g) => [0.1, 0.9].map((q) => Math.round(g[Math.floor(q * (g.length - 1))] * 2) / 2)
ops.asOf = today
ops.runMinutes = minutes
ops.headways = running.map((l) => ({ line: l.id, peak: band(gapsIn(l.id, 450, 570)), offPeak: band(gapsIn(l.id, 660, 960)) }))
delete ops.firstLast; delete ops.firstLastSource
fs.writeFileSync(path.join(DIR, 'ops.json'), JSON.stringify(ops, null, 2) + '\n')

const count = (k) => packed[k].reduce((n, r) => n + r.length - 1, 0)
console.log(`Timetable for ${date}: ${Object.keys(packed).map((k) => `${k} ${count(k)} trains`).join(', ')}; ${paths.length} paths, ${runs.length} patterns, ${ids.length} stations; ${skips} hops that skip stations`)
console.log('Gaps:', ops.headways.map((h) => `${h.line} ${h.peak.join('-')}/${h.offPeak.join('-')}`).join(', '))
for (const c of coming) console.log('coming, not included yet:', c)
