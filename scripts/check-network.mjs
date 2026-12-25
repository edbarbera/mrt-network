#!/usr/bin/env node
// Validates src/cities/sg/{lines,stations,shapes,future-stops}.json. Exit code 1 on any failure.
//   node scripts/check-network.mjs [YYYY-MM-DD]   counts are taken as of this date (default: today, Singapore)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/cities/sg')
const load = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))
const lines = load('lines.json'), stations = load('stations.json'), shapes = load('shapes.json'), future = load('future-stops.json')
const asOf = process.argv[2] ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Singapore' }).format(new Date())

// Official network size by date. MRT/LRT totals and per-line counts: Wikipedia "List of Singapore MRT stations" (146 as of
// July 2026, citing LTA and the LTA system map) and "List of Singapore LRT stations" (42), read 2026-12-24.
// EWL there counts the airport branch: 33 + Expo + Changi Airport = 35. TEL5/DTL3e (26 Dec 2026) add three stations.
const BASE = { from: '2026-07-12', mrt: 146, lrt: 42, NSL: 27, 'EWL+CGL': 35, NEL: 17, CCL: 33, DTL: 35, TEL: 27, BPL: 13, SKL: 14, PGL: 15 }
const DEC26 = { ...BASE, from: '2026-12-26', mrt: 149, DTL: 37, TEL: 29 }
const OFFICIAL = asOf >= DEC26.from ? DEC26 : BASE

const errors = [], exceptions = []
const check = (ok, msg) => { if (!ok) errors.push(msg) }
const metres = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos((1.35 * Math.PI) / 180), (a[1] - b[1]) * 111320)
const ISO = /^\d{4}-\d\d-\d\d$/

const byId = new Map(stations.map((s) => [s.id, s]))
check(byId.size === stations.length, 'duplicate station ids')
const lineById = new Map(lines.map((l) => [l.id, l]))
const codes = new Map()
for (const s of stations) {
  check(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.id), `${s.id}: id not kebab-case ASCII`)
  check(s.lat > 1.2 && s.lat < 1.48 && s.lng > 103.6 && s.lng < 104.05, `${s.id}: outside Singapore (${s.lat}, ${s.lng})`)
  check(s.stops.length > 0, `${s.id}: no stops`)
  for (const x of s.stops) {
    check(!codes.has(x.code), `code ${x.code} on both ${codes.get(x.code)} and ${s.id}`)
    codes.set(x.code, s.id)
    check(lineById.has(x.line), `${s.id}: unknown line ${x.line}`)
    check(['underground', 'elevated', 'at-grade'].includes(x.level), `${s.id} ${x.code}: level ${x.level}`)
    check(!(x.opened && x.expected), `${s.id} ${x.code}: both opened and expected`)
    if (x.passedFrom) check(ISO.test(x.passedFrom) && x.opened > x.passedFrom && x.passedFrom >= lineById.get(x.line)?.opened, `${s.id} ${x.code}: passedFrom ${x.passedFrom} does not fit opened ${x.opened}`)
    if (x.opened) {
      check(ISO.test(x.opened), `${s.id} ${x.code}: opened ${x.opened} is not an ISO date`)
      check(x.opened >= (lineById.get(x.line)?.opened ?? '9999'), `${s.id} ${x.code}: opened ${x.opened}, before its line`)
    }
  }
  for (const e of s.exits) if (metres([e.lng, e.lat], [s.lng, s.lat]) > 400) exceptions.push(`${s.id}: exit ${e.code} is ${Math.round(metres([e.lng, e.lat], [s.lng, s.lat]))} m from the station point`)
}

const wanted = new Set()
let farthest = [0, ''], longest = [0, '']
for (const l of lines) {
  check(!!l.opened !== !!l.expected, `${l.id}: needs exactly one of opened / expected`)
  if (l.loop) check(l.branches.some((b) => b[0] === b.at(-1)), `${l.id}: loop without a closed branch`)
  if (l.opened) check(stations.some((s) => s.stops.some((x) => x.line === l.id && x.opened === l.opened)), `${l.id}: no stop opened on line date ${l.opened}`)
  const served = new Set(l.branches.flat())
  for (const s of stations) for (const x of s.stops) if (x.line === l.id && x.opened) check(served.has(s.id), `${s.id} ${x.code}: open but in no ${l.id} branch`)
  for (const b of l.branches) b.forEach((id, i) => {
    const s = byId.get(id)
    check(s, `${l.id}: branch station ${id} missing`)
    if (!s) return
    const stop = s.stops.filter((x) => x.line === l.id)
    check(stop.length, `${l.id}: ${id} has no ${l.id} stop`)
    if (l.opened) check(stop.some((x) => x.opened), `${l.id}: ${id} is in an operating branch without an opened date`)
    if (!i) return
    const prev = byId.get(b[i - 1]), key = `${l.id}:${b[i - 1]}:${id}`, shape = shapes[key]
    wanted.add(key)
    check(shape?.length >= 2, `shape ${key} missing`)
    if (!shape?.length || !prev) return
    for (const [p, st] of [[shape[0], prev], [shape.at(-1), s]]) {
      const d = metres(p, [st.lng, st.lat])
      const msg = `shape ${key}: endpoint ${Math.round(d)} m from ${st.id}`
      // Unopened platforms can sit a long walk from today's station; list those instead of moving the station point.
      if (!l.opened && d > 250 && d <= 350) exceptions.push(msg); else check(d <= 250, msg)
      if (d > farthest[0]) farthest = [d, `${key} at ${st.id}`]
    }
    // A wrong path (reversing, going round a loop) shows up as a big detour.
    const len = shape.slice(1).reduce((t, p, k) => t + metres(shape[k], p), 0), ratio = len / metres(shape[0], shape.at(-1))
    if (ratio > longest[0]) longest = [ratio, key]
    check(ratio < 2.5, `shape ${key}: ${ratio.toFixed(1)}x the straight distance`)
    if (i > 1) { const before = shapes[`${l.id}:${b[i - 2]}:${b[i - 1]}`]; if (before) check(metres(before.at(-1), shape[0]) < 30, `shape ${key}: starts ${Math.round(metres(before.at(-1), shape[0]))} m from the previous one`) }
  })
}
for (const k of Object.keys(shapes)) check(wanted.has(k), `shape ${k} belongs to no branch`)

for (const f of future) {
  check(lineById.has(f.line), `future stop: unknown line ${f.line}`)
  for (const id of [f.afterStation, f.beforeStation, f.station]) if (id) check(byId.has(id), `future stop: unknown station ${id}`)
  if (f.code) check(codes.get(f.code) === f.station, `future stop ${f.code}: not a code of ${f.station}`)
}

const open = (x) => x.opened && x.opened <= asOf
const operating = stations.filter((s) => s.stops.some(open)), soon = stations.filter((s) => s.stops.some((x) => x.opened) && !s.stops.some(open))
for (const s of [...operating, ...soon]) {
  check(s.names.zh, `${s.id}: no Chinese name`)
  check(s.exits.length, `${s.id}: no exits`)
  if (!s.names.ta) exceptions.push(`${s.id}: no Tamil name`)
  const dup = s.exits.map((e) => e.code).filter((c, i, a) => a.indexOf(c) !== i)
  if (dup.length) exceptions.push(`${s.id}: exit code ${dup} at two places in LTA data`)
}
const noZh = stations.filter((s) => !s.names.zh).map((s) => s.id)
if (noZh.length) exceptions.push(`no Chinese name (unopened): ${noZh.join(', ')}`)
const undated = stations.flatMap((s) => s.stops.filter((x) => !x.opened && !x.expected).map((x) => `${x.code} ${s.id}`))
if (undated.length) exceptions.push(`no opening date announced: ${undated.join(', ')}`)

const count = (ids) => operating.filter((s) => s.stops.some((x) => open(x) && ids.includes(x.line))).length
const actual = { mrt: count(lines.filter((l) => l.mode === 'mrt').map((l) => l.id)), lrt: count(lines.filter((l) => l.mode === 'lrt').map((l) => l.id)) }
for (const k of Object.keys(OFFICIAL)) if (!['from', 'mrt', 'lrt'].includes(k)) actual[k] = count(k.split('+'))
if (asOf < BASE.from) exceptions.push(`no official counts for ${asOf}; count check skipped`)
else for (const [k, n] of Object.entries(actual)) check(n === OFFICIAL[k], `${k}: ${n} operating stations, official ${OFFICIAL[k]}`)

console.log(`As of ${asOf}: ${operating.length} operating stations, ${soon.length} dated later (${soon.map((s) => s.id).join(', ')}), ${stations.length - operating.length - soon.length} future`)
console.log('Operating counts, ours/official: ' + Object.entries(actual).map(([k, n]) => `${k} ${n}/${OFFICIAL[k]}`).join(', '))
console.log(`Shapes ${Object.keys(shapes).length}; worst endpoint ${Math.round(farthest[0])} m (${farthest[1]}); worst detour ${longest[0].toFixed(2)}x (${longest[1]})`)
for (const e of exceptions) console.log('exception:', e)
for (const e of errors) console.error('FAIL', e)
console.log(errors.length ? `${errors.length} failures` : 'OK')
process.exit(errors.length ? 1 : 0)
