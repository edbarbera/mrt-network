#!/usr/bin/env node
// Builds src/cities/sg/exits.json: what each station exit leads to. Contract: docs/DATA.md
//
//   node scripts/build-exits.mjs [cache-folder]
//
// Source: github.com/satviksinha/sg-mrt (MIT), which compiled the lists from Wikipedia and Land Transport Guru.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const CITY = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/cities/sg'), CACHE = process.argv[2]
const MODEL = 'https://raw.githubusercontent.com/satviksinha/sg-mrt/97bf5b208d896eee6af77454725cc53af0224066/data/'
async function get(name, file) {
  const kept = CACHE && path.join(CACHE, name)
  if (kept && fs.existsSync(kept)) return JSON.parse(fs.readFileSync(kept, 'utf8'))
  const r = await fetch(MODEL + file)
  if (!r.ok) throw new Error(`${r.status} for ${file}`)
  return r.json()
}
const FILES = ['NS', 'EW', 'NE', 'CC', 'DT', 'TE', 'LRT']
const facts = await Promise.all(FILES.map((l) => get(`facts-${l}.json`, `facts/${l}.json`)))
const stations = JSON.parse(fs.readFileSync(path.join(CITY, 'stations.json'), 'utf8'))

const SHORT = [[/\bUpp\b/g, 'Upper'], [/\bBt\b/g, 'Bukit'], [/\bLor\b/g, 'Lorong'], [/\bRd\b/g, 'Road'], [/\bAve\b/g, 'Avenue'], [/\bPri\b/g, 'Primary'], [/\bSec\b/g, 'Secondary'], [/\bS[’']pore\b/g, 'Singapore'], [/\bNPC\b/g, 'Neighbourhood Police Centre'], [/\bCondo\b/gi, 'Condominium']]
const tidy = (t) => SHORT.reduce((s, [a, b]) => s.replace(a, b), t.replace(/’/g, "'")).replace(/\s+/g, ' ').trim()
/** Leftovers of sentences and lists that name no place. */
const named = (t) => t.length > 2 && !/^\d+( and \d+)*$|^as well as|^bus interchanges?$|downtown line$/i.test(t)

/** Exits whose letter in LTA's data is not the one in the source, matched by where they are: [station and exit]: [line file, exit]. */
const SAME = { 'bukit-panjang A': ['DT', 'A1'], 'bukit-panjang B': ['DT', 'B'], 'bukit-panjang C': ['LRT', 'C'], 'bukit-panjang D': ['LRT', 'D'], 'bukit-panjang LRT A': ['LRT', 'A'], 'bukit-panjang LRT B': ['LRT', 'B'], 'changi-airport A': ['EW', 'T2'], 'changi-airport B': ['EW', 'T3'] }
/** Last day of a closure, where the source gives one. */
const UNTIL = { 'ang-mo-kio D': '2028-06-30', 'boon-lay C': '2027-08-31' }

const out = {}, lost = []
for (const s of stations) {
  const lists = facts.map((f) => f[s.id]?.exits).filter(Boolean)
  if (!lists.length) continue
  const done = new Set()
  out[s.id] = s.exits.flatMap(({ code }) => {
    if (done.has(code)) return []
    done.add(code)
    const key = `${s.id} ${code}`, [file, letter] = SAME[key] ?? []
    const rows = file ? facts[FILES.indexOf(file)][s.id].exits.filter((e) => e.code === letter) : lists.flat().filter((e) => e.code === code)
    if (!rows.length) { lost.push(key); return [] }
    const to = rows.flatMap((e) => e.to).map(tidy).filter(named).filter((t, i, all) => all.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i)
    const shut = rows.find((e) => e.status)?.status
    return [{ code, to, ...(shut ? { closed: shut[0].toUpperCase() + shut.slice(1), ...(UNTIL[key] ? { until: UNTIL[key] } : {}) } : {}) }]
  })
  if (!out[s.id].length) delete out[s.id]
}
fs.writeFileSync(path.join(CITY, 'exits.json'), `{\n${Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n}\n`)
console.log(`${Object.values(out).flat().length} exits at ${Object.keys(out).length} stations. Nothing known for: ${lost.join(', ') || 'none'}`)
