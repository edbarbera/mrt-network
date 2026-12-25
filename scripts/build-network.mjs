#!/usr/bin/env node
// Builds src/cities/sg/{lines,stations,shapes,future-stops}.json. Contract: docs/DATA.md
//
//   node scripts/build-network.mjs          rebuild from data/raw (offline)
//   node scripts/build-network.mjs --fetch  first refresh data/raw/osm-extra.json and data/raw/wiki-stations.json
//
// Sources: OpenStreetMap (ODbL), LTA MRT/LRT exits (data.gov.sg), Wikipedia (CC BY-SA),
// data/raw/zh.csv (official Chinese names).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const RAW = path.join(ROOT, 'data/raw')
const OUT = path.join(ROOT, 'src/cities/sg')
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const slug = (s) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// ---------------------------------------------------------------- network definition

const T = 'smrt', B = 'sbs'
const OPERATOR = { [T]: 'SMRT Trains', [B]: 'SBS Transit' }
const LINES = [
  { id: 'NSL', name: 'North South Line', short: 'NS', color: '#D42E12', mode: 'mrt', operator: OPERATOR[T], opened: '1987-11-07' },
  { id: 'EWL', name: 'East West Line', short: 'EW', color: '#009645', mode: 'mrt', operator: OPERATOR[T], opened: '1987-12-12' },
  { id: 'CGL', name: 'Changi Airport Branch', short: 'CG', color: '#009645', mode: 'mrt', operator: OPERATOR[T], opened: '2001-01-10' },
  { id: 'NEL', name: 'North East Line', short: 'NE', color: '#9900AA', mode: 'mrt', operator: OPERATOR[B], opened: '2003-06-20' },
  { id: 'CCL', name: 'Circle Line', short: 'CC', color: '#FA9E0D', mode: 'mrt', operator: OPERATOR[T], opened: '2009-05-28', loop: true },
  { id: 'DTL', name: 'Downtown Line', short: 'DT', color: '#005EC4', mode: 'mrt', operator: OPERATOR[B], opened: '2013-12-22' },
  { id: 'TEL', name: 'Thomson-East Coast Line', short: 'TE', color: '#9D5B25', mode: 'mrt', operator: OPERATOR[T], opened: '2020-01-31' },
  { id: 'BPL', name: 'Bukit Panjang LRT', short: 'BP', color: '#748477', mode: 'lrt', operator: OPERATOR[T], opened: '1999-11-06', loop: true },
  { id: 'SKL', name: 'Sengkang LRT', short: 'SK', color: '#748477', mode: 'lrt', operator: OPERATOR[B], opened: '2003-01-18', loop: true },
  { id: 'PGL', name: 'Punggol LRT', short: 'PG', color: '#748477', mode: 'lrt', operator: OPERATOR[B], opened: '2005-01-29', loop: true },
  { id: 'JRL', name: 'Jurong Region Line', short: 'JR', color: '#0099AA', mode: 'mrt', operator: 'Singapore One Rail', expected: '2028' },
  { id: 'CRL', name: 'Cross Island Line', short: 'CR', color: '#97C616', mode: 'mrt', operator: 'To be announced', expected: '2030' },
]

const parse = (s) => s.trim().split(/\s*\|\s*/).map((x) => { const i = x.indexOf(' '); return { code: x.slice(0, i), name: x.slice(i + 1) } })
const CCL_LOOP = parse(`CC4 Promenade|CC5 Nicoll Highway|CC6 Stadium|CC7 Mountbatten|CC8 Dakota|CC9 Paya Lebar|CC10 MacPherson|CC11 Tai Seng|CC12 Bartley|CC13 Serangoon|CC14 Lorong Chuan|CC15 Bishan|CC16 Marymount|CC17 Caldecott|CC19 Botanic Gardens|CC20 Farrer Road|CC21 Holland Village|CC22 Buona Vista|CC23 one-north|CC24 Kent Ridge|CC25 Haw Par Villa|CC26 Pasir Panjang|CC27 Labrador Park|CC28 Telok Blangah|CC29 HarbourFront|CC30 Keppel|CC31 Cantonment|CC32 Prince Edward Road|CC33 Marina Bay|CC34 Bayfront|CC4 Promenade`)
// osm: relation ids whose tracks carry the branch (first = preferred direction). straight: no published alignment.
const BRANCHES = [
  { line: 'NSL', osm: [2312797], stops: parse(`NS1 Jurong East|NS2 Bukit Batok|NS3 Bukit Gombak|NS4 Choa Chu Kang|NS5 Yew Tee|NS7 Kranji|NS8 Marsiling|NS9 Woodlands|NS10 Admiralty|NS11 Sembawang|NS12 Canberra|NS13 Yishun|NS14 Khatib|NS15 Yio Chu Kang|NS16 Ang Mo Kio|NS17 Bishan|NS18 Braddell|NS19 Toa Payoh|NS20 Novena|NS21 Newton|NS22 Orchard|NS23 Somerset|NS24 Dhoby Ghaut|NS25 City Hall|NS26 Raffles Place|NS27 Marina Bay|NS28 Marina South Pier`) },
  { line: 'EWL', osm: [2312796], stops: parse(`EW1 Pasir Ris|EW2 Tampines|EW3 Simei|EW4 Tanah Merah|EW5 Bedok|EW6 Kembangan|EW7 Eunos|EW8 Paya Lebar|EW9 Aljunied|EW10 Kallang|EW11 Lavender|EW12 Bugis|EW13 City Hall|EW14 Raffles Place|EW15 Tanjong Pagar|EW16 Outram Park|EW17 Tiong Bahru|EW18 Redhill|EW19 Queenstown|EW20 Commonwealth|EW21 Buona Vista|EW22 Dover|EW23 Clementi|EW24 Jurong East|EW25 Chinese Garden|EW26 Lakeside|EW27 Boon Lay|EW28 Pioneer|EW29 Joo Koon|EW30 Gul Circle|EW31 Tuas Crescent|EW32 Tuas West Road|EW33 Tuas Link`) },
  { line: 'CGL', osm: [7981690], stops: parse(`CG Tanah Merah|CG1 Expo|CG2 Changi Airport`) },
  { line: 'NEL', osm: [2293545], stops: parse(`NE1 HarbourFront|NE3 Outram Park|NE4 Chinatown|NE5 Clarke Quay|NE6 Dhoby Ghaut|NE7 Little India|NE8 Farrer Park|NE9 Boon Keng|NE10 Potong Pasir|NE11 Woodleigh|NE12 Serangoon|NE13 Kovan|NE14 Hougang|NE15 Buangkok|NE16 Sengkang|NE17 Punggol|NE18 Punggol Coast`) },
  { line: 'CCL', osm: [2076291], stops: CCL_LOOP },
  { line: 'CCL', osm: [7981669], stops: parse(`CC1 Dhoby Ghaut|CC2 Bras Basah|CC3 Esplanade|CC4 Promenade`) },
  { line: 'DTL', osm: [2313458], ways: 'DTL', stops: parse(`DT1 Bukit Panjang|DT2 Cashew|DT3 Hillview|DT4 Hume|DT5 Beauty World|DT6 King Albert Park|DT7 Sixth Avenue|DT8 Tan Kah Kee|DT9 Botanic Gardens|DT10 Stevens|DT11 Newton|DT12 Little India|DT13 Rochor|DT14 Bugis|DT15 Promenade|DT16 Bayfront|DT17 Downtown|DT18 Telok Ayer|DT19 Chinatown|DT20 Fort Canning|DT21 Bencoolen|DT22 Jalan Besar|DT23 Bendemeer|DT24 Geylang Bahru|DT25 Mattar|DT26 MacPherson|DT27 Ubi|DT28 Kaki Bukit|DT29 Bedok North|DT30 Bedok Reservoir|DT31 Tampines West|DT32 Tampines|DT33 Tampines East|DT34 Upper Changi|DT35 Expo|DT36 Xilin|DT37 Sungei Bedok`) },
  { line: 'TEL', osm: [2383439], ways: 'TEL', stops: parse(`TE1 Woodlands North|TE2 Woodlands|TE3 Woodlands South|TE4 Springleaf|TE5 Lentor|TE6 Mayflower|TE7 Bright Hill|TE8 Upper Thomson|TE9 Caldecott|TE11 Stevens|TE12 Napier|TE13 Orchard Boulevard|TE14 Orchard|TE15 Great World|TE16 Havelock|TE17 Outram Park|TE18 Maxwell|TE19 Shenton Way|TE20 Marina Bay|TE22 Gardens by the Bay|TE23 Tanjong Rhu|TE24 Katong Park|TE25 Tanjong Katong|TE26 Marine Parade|TE27 Marine Terrace|TE28 Siglap|TE29 Bayshore|TE30 Bedok South|TE31 Sungei Bedok`) },
  { line: 'BPL', osm: [9664084], stops: parse(`BP1 Choa Chu Kang|BP2 South View|BP3 Keat Hong|BP4 Teck Whye|BP5 Phoenix|BP6 Bukit Panjang`) },
  { line: 'BPL', osm: [9664084], stops: parse(`BP6 Bukit Panjang|BP7 Petir|BP8 Pending|BP9 Bangkit|BP10 Fajar|BP11 Segar|BP12 Jelapang|BP13 Senja|BP6 Bukit Panjang`) },
  { line: 'SKL', osm: [2312985], stops: parse(`STC Sengkang|SE1 Compassvale|SE2 Rumbia|SE3 Bakau|SE4 Kangkar|SE5 Ranggung|STC Sengkang`) },
  { line: 'SKL', osm: [9663108], stops: parse(`STC Sengkang|SW1 Cheng Lim|SW2 Farmway|SW3 Kupang|SW4 Thanggam|SW5 Fernvale|SW6 Layar|SW7 Tongkang|SW8 Renjong|STC Sengkang`) },
  { line: 'PGL', osm: [9663919], stops: parse(`PTC Punggol|PE1 Cove|PE2 Meridian|PE3 Coral Edge|PE4 Riviera|PE5 Kadaloor|PE6 Oasis|PE7 Damai|PTC Punggol`) },
  { line: 'PGL', osm: [9663920], stops: parse(`PTC Punggol|PW1 Sam Kee|PW2 Teck Lee|PW3 Punggol Point|PW4 Samudera|PW5 Nibong|PW6 Sumang|PW7 Soo Teck|PTC Punggol`) },
  { line: 'JRL', osm: [8312417], stops: parse(`JS1 Choa Chu Kang|JS2 Choa Chu Kang West|JS3 Tengah|JS4 Hong Kah|JS5 Corporation|JS6 Jurong West|JS7 Bahar Junction|JS8 Boon Lay|JS9 Enterprise|JS10 Tukang|JS11 Jurong Hill|JS12 Jurong Pier`) },
  { line: 'JRL', osm: [8312416], stops: parse(`JS3 Tengah|JE1 Tengah Plantation|JE2 Tengah Park|JE3 Bukit Batok West|JE4 Toh Guan|JE5 Jurong East|JE6 Jurong Town Hall|JE7 Pandan Reservoir`) },
  { line: 'JRL', osm: [8312414], stops: parse(`JS7 Bahar Junction|JW1 Gek Poh|JW2 Tawas|JW3 Nanyang Gateway|JW4 Nanyang Crescent|JW5 Peng Kang Hill`) },
  // CR20 and CR22 are announced but unnamed: the official code stands in for the name.
  // "The exact track alignment of Phase 3 is yet to be announced as of July 2026": straight lines from CR19 on.
  { line: 'CRL', osm: [9627857], straightFrom: 'CR19', stops: parse(`CR1 Changi Terminal 5|CR2 Aviation Park|CR3 Loyang|CR4 Pasir Ris East|CR5 Pasir Ris|CR6 Tampines North|CR7 Defu|CR8 Hougang|CR9 Serangoon North|CR10 Tavistock|CR11 Ang Mo Kio|CR12 Teck Ghee|CR13 Bright Hill|CR14 Turf City|CR15 King Albert Park|CR16 Maju|CR17 Clementi|CR18 West Coast|CR19 Jurong Lake District|CR20 CR20|CR21 Jurong Pier|CR22 CR22|CR23 Gul Circle`) },
  { line: 'CRL', osm: [14639599], stops: parse(`CP1 Pasir Ris|CP2 Elias|CP3 Riviera|CP4 Punggol`) },
]

// Announced or built stations that trains skip or do not reach yet. Never in an operating branch.
// `after`/`before` follow branch order; no `before` = extension past the last stop; DTL2e runs past the first stop.
// No code = none published for that line. No expected = opening tied to local development, no date given.
const FUTURE_STOPS = [
  { line: 'NSL', code: 'NS3A', name: 'Brickland', after: 'Bukit Gombak', before: 'Choa Chu Kang', expected: '2034' },
  { line: 'NSL', code: 'NS6', name: 'Sungei Kadut', after: 'Yew Tee', before: 'Kranji', expected: '2035' },
  { line: 'CCL', code: 'CC18', name: 'Bukit Brown', after: 'Caldecott', before: 'Botanic Gardens' },
  { line: 'TEL', code: 'TE10', name: 'Mount Pleasant', after: 'Caldecott', before: 'Stevens' },
  { line: 'TEL', code: 'TE21', name: 'Marina South', after: 'Marina Bay', before: 'Gardens by the Bay' },
  { line: 'TEL', code: 'TE22A', name: "Founders' Memorial", after: 'Gardens by the Bay', before: 'Tanjong Rhu', expected: '2028' },
  { line: 'TEL', code: 'TE32', name: 'Changi Terminal 5', after: 'Sungei Bedok', expected: 'mid-2030s' },
  { line: 'DTL', code: 'DE1', name: 'DE1', after: 'Bukit Panjang', expected: '2035' },
  { line: 'DTL', code: 'DE2', name: 'Sungei Kadut', after: 'DE1', expected: '2035' },
  { line: 'JRL', name: 'West Coast', after: 'Pandan Reservoir', expected: 'late 2030s' },
  { line: 'JRL', name: 'Kent Ridge', after: 'West Coast', expected: 'early 2040s' },
]

// ---------------------------------------------------------------- dates, levels, depths

const EXPECTED = {
  // JRL stages 1, 2, 3 and CRL phases: Wikipedia line articles, citing LTA / Straits Times 2026.
  '2028': 'JS1 JS2 JS3 JS4 JS5 JS6 JS7 JS8 JW1 JW2 JE1 JE2 JE3 JE4 JE5 JE6 JE7',
  '2029': 'JS9 JS10 JS11 JS12 JW3 JW4 JW5',
  '2030': 'CR2 CR3 CR4 CR5 CR6 CR7 CR8 CR9 CR10 CR11 CR12 CR13',
  '2032': 'CR14 CR15 CR16 CR17 CR18 CR19 CP1 CP2 CP3 CP4',
  'mid-2030s': 'CR1',
  'late 2030s': 'CR20 CR21 CR22 CR23',
}
// Most dates come from Wikipedia infoboxes (wiki-stations.json). These are the ones an infobox cannot give per code:
// LRT stops (List of Singapore LRT stations + line articles), and codes that joined an existing station.
const OPENED = {
  '1990-03-10': 'NS1 NS4', // Branch Line Jurong East - Choa Chu Kang; the station itself opened 1988-11-05 on the EWL
  '1988-11-05': 'EW24',
  '1989-11-04': 'EW4',
  '2001-01-10': 'CG', // airport branch shuttle Tanah Merah - Expo
  '1999-11-06': 'BP1 BP2 BP3 BP4 BP5 BP6 BP7 BP8 BP9 BP10 BP11 BP12 BP13',
  '2003-01-18': 'STC SE1 SE2 SE3 SE4 SE5',
  '2005-01-29': 'SW4 SW5 SW6 SW7 SW8 PTC PE1 PE2 PE3 PE4 PE5',
  '2007-06-15': 'PE6', '2007-11-15': 'SW2', '2011-06-20': 'PE7', '2013-01-01': 'SW1', '2015-06-27': 'SW3',
  '2014-06-29': 'PW5 PW6 PW7', '2016-02-29': 'PW1', '2016-12-29': 'PW3', '2017-03-31': 'PW4', '2024-08-15': 'PW2',
  '2026-12-26': 'TE30 TE31 DT36 DT37',
}
// Stops that opened on track already in use: the day trains began to run through. Without it the line would show a gap there.
const PASSED = {
  '1988-03-12': 'EW22', // Dover, built around the running line: https://en.wikipedia.org/wiki/Dover_MRT_station
  '1996-02-10': 'NS12', // Canberra, built on a working stretch: https://en.wikipedia.org/wiki/North%E2%80%93South_Line_(Singapore)
  '2003-06-20': 'NE11 NE15', // Woodleigh and Buangkok, finished but kept shut when the line opened: https://landtransportguru.net/woodleigh-station https://landtransportguru.net/buangkok-station
  '2005-01-29': 'SW1 SW2 SW3 PE6 PE7', // LRT stops shut when their loops began: https://en.wikipedia.org/wiki/Sengkang_LRT_line https://en.wikipedia.org/wiki/Punggol_LRT_line
  '2014-06-29': 'PW1 PW2 PW3 PW4', // The same on the Punggol west loop: https://landtransportguru.net/teck-lee-station
  '2015-12-27': 'DT4', // Hume, a shell on Downtown Line stage 2: https://landtransportguru.net/hume-station
}
const byCode = (table) => Object.fromEntries(Object.entries(table).flatMap(([v, codes]) => codes.split(' ').map((c) => [c, v])))
const expectedOf = byCode(EXPECTED), openedOf = byCode(OPENED), passedOf = byCode(PASSED)
for (const f of FUTURE_STOPS) if (f.code && f.expected) expectedOf[f.code] = f.expected

const UNDERGROUND_EWL = new Set(['EW11', 'EW12', 'EW13', 'EW14', 'EW15', 'EW16', 'EW17', 'CG2'])
function levelOf(line, code) {
  if (['BPL', 'SKL', 'PGL', 'JRL'].includes(line)) return 'elevated'
  if (line === 'NSL') {
    if (code === 'NS17') return 'at-grade' // "the only ground-level station on the MRT network"
    return parseInt(code.slice(2)) < 17 ? 'elevated' : 'underground'
  }
  if (line === 'EWL' || line === 'CGL') return UNDERGROUND_EWL.has(code) ? 'underground' : 'elevated'
  return 'underground'
}
// Only depths that Wikipedia backs with a citation. Pasir Ris (47) and King Albert Park (50) describe
// unopened CRL platforms and are left out.
const DEPTH = {
  'Dhoby Ghaut': 28, 'Marina Bay': 40, Expo: 25, 'City Hall': 22, Promenade: 42, 'Bras Basah': 35, Bencoolen: 43,
  Cantonment: 28, Caldecott: 35, 'Bright Hill': 20, 'Katong Park': 26.8, 'Tanjong Rhu': 15.3, 'Nicoll Highway': 21.5,
  'Shenton Way': 38, Elias: 40,
}

// ---------------------------------------------------------------- --fetch

const UA = 'mrt-map-builder/1.0'
const BBOX = '1.2,103.6,1.48,104.05'
async function overpass(query) {
  const errors = []
  for (const host of ['https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']) {
    try {
      const r = await fetch(host, { method: 'POST', headers: { 'User-Agent': UA }, body: new URLSearchParams({ data: `[out:json][timeout:80];${query}` }), signal: AbortSignal.timeout(90000) })
      if (r.ok) return (await r.json()).elements
      errors.push(`${r.status} ${(await r.text()).replace(/<[^>]+>|\s+/g, ' ').slice(0, 200)}`)
    } catch (e) { errors.push(String(e)) }
    await new Promise((done) => setTimeout(done, 3000))
  }
  throw new Error(`Overpass unavailable: ${query.slice(0, 80)}\n${errors.join('\n')}`)
}
async function wiki(params) {
  const r = await fetch('https://en.wikipedia.org/w/api.php', { method: 'POST', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000),
    body: new URLSearchParams({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', format: 'json', formatversion: '2', ...params }) })
  return (await r.json()).query
}
const strip = (t) => t.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>/g, '').replace(/<ref[\s\S]*?<\/ref>/g, '').replace(/\u00ad/g, '')
const allNames = () => [...new Set([...BRANCHES.flatMap((b) => b.stops.map((s) => s.name)), ...FUTURE_STOPS.map((f) => f.name)])]

async function refresh() {
  const relIds = [...new Set(BRANCHES.flatMap((b) => b.osm))]
  const [relations, stopNodes, points, ways] = await Promise.all([
    overpass(`relation(id:${relIds.join(',')});out geom;`),
    overpass(`relation(id:${relIds.join(',')});node(r);out;`),
    overpass(`(nwr[railway=station](${BBOX});nwr["construction:railway"~"station|stop"](${BBOX});nwr[construction~"^(station|stop)$"](${BBOX});node["construction:public_transport"](${BBOX}););out center tags;`),
    overpass(`way[railway=construction][ref~"^(TEL|DTL)$"](${BBOX});out geom;`),
  ])
  const have = new Set(readJson(path.join(RAW, 'osm-rail.json')).elements.map((e) => e.id))
  const dedup = new Map(points.map((p) => [p.type + p.id, p]))
  fs.writeFileSync(path.join(RAW, 'osm-extra.json'), JSON.stringify({
    fetched: new Date().toISOString().slice(0, 10), attribution: '(c) OpenStreetMap contributors, ODbL',
    relations: relations.filter((r) => !have.has(r.id)), stopNodes, points: [...dedup.values()], ways,
  }))

  const stations = {}
  const titles = allNames().map((n) => [n, `${n} ${/^(DE1|CR\d+)$/.test(n) ? 'MRT' : lrtOnly.has(n) ? 'LRT' : 'MRT'} station`])
  for (let i = 0; i < titles.length; i += 40) {
    const chunk = titles.slice(i, i + 40)
    const q = await wiki({ titles: chunk.map((c) => c[1]).join('|') })
    const step = new Map([...(q.normalized ?? []), ...(q.redirects ?? [])].map((r) => [r.from, r.to]))
    const pages = new Map(q.pages.map((p) => [p.title, p.revisions?.[0].slots.main.content]))
    for (const [name, asked] of chunk) {
      let title = asked
      for (let hop = 0; hop < 4 && step.has(title); hop++) title = step.get(title)
      const text = pages.get(title)
      if (!text || !/ station$/.test(title)) continue // redirect to a line article
      const t = strip(text)
      const field = (n) => (t.match(new RegExp(`\\n\\s*\\|\\s*${n}\\s*=[ \\t]*(.*)`)) ?? [])[1]?.trim() ?? ''
      const opened = field('opened').split(/<br\s*\/?>/i).map((seg) => {
        const m = seg.match(/date and age\|(?:df=yes\|)?(\d{4})\|(\d\d?)\|(\d\d?)/i)
        return m && { date: [m[1], m[2].padStart(2, '0'), m[3].padStart(2, '0')].join('-'), label: seg.replace(/\{\{.*?\}\}/g, '').trim() }
      }).filter(Boolean)
      const coord = field('coordinates').match(/Coord\|\s*(1\.\d+)\s*\|\s*(103\.\d+)/i)
      stations[name] = { title, ta: field('taname'), ms: field('msname'), opened, coord: coord ? [+coord[1], +coord[2]] : undefined }
    }
  }
  const lists = await wiki({ titles: 'List of Singapore MRT stations|List of Singapore LRT stations' })
  for (const p of lists.pages) {
    for (const row of strip(p.revisions[0].slots.main.content).split(/\n\|-/)) {
      const head = row.match(/!\s*scope="?row"?[^\n]*?\|\s*(?:''.*?)?\[\[([^\]|]+)\|([^\]]+)\]\]/)
      if (!head || !allNames().some((n) => n.toLowerCase() === head[2].toLowerCase())) continue
      const name = allNames().find((n) => n.toLowerCase() === head[2].toLowerCase())
      // Only a name cell ({{lang|zh|..}} or a bare "|..||" cell), never Chinese text in a citation title.
      const zh = row.match(/\{\{lang\|zh\|([\u4e00-\u9fff]+)\}\}|^\|\s*([\u4e00-\u9fff]+)\s*\|\|/m)?.slice(1).find(Boolean)
      const ta = row.match(/[\u0b80-\u0bff][\u0b80-\u0bff\u200c .-]*[\u0b80-\u0bff]/)?.[0]
      Object.assign((stations[name] ??= {}), zh && { listZh: zh }, ta && { listTa: ta })
    }
  }
  fs.writeFileSync(path.join(RAW, 'wiki-stations.json'), JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), source: 'https://en.wikipedia.org/wiki/List_of_Singapore_MRT_stations and station articles, CC BY-SA', stations }, null, 1))
}
const mrtNames = new Set(BRANCHES.filter((b) => !['BPL', 'SKL', 'PGL'].includes(b.line)).flatMap((b) => b.stops.map((s) => s.name)))
const lrtOnly = new Set(BRANCHES.flatMap((b) => b.stops.map((s) => s.name)).filter((n) => !mrtNames.has(n)))

if (process.argv.includes('--fetch')) await refresh()

// ---------------------------------------------------------------- geometry

const R = 111320, KX = Math.cos((1.35 * Math.PI) / 180)
const metres = (a, b) => Math.hypot((a[0] - b[0]) * R * KX, (a[1] - b[1]) * R)
const round = (p) => [+p[0].toFixed(5), +p[1].toFixed(5)]
function project(p, a, b) {
  const dx = (b[0] - a[0]) * KX, dy = b[1] - a[1], len = dx * dx + dy * dy
  const t = len ? Math.max(0, Math.min(1, (((p[0] - a[0]) * KX) * dx + (p[1] - a[1]) * dy) / len)) : 0
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}
function simplify(pts, tol = 8) {
  if (pts.length < 3) return pts
  let worst = 0, at = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const d = metres(pts[i], project(pts[i], pts[0], pts.at(-1)))
    if (d > worst) { worst = d; at = i }
  }
  return worst <= tol ? [pts[0], pts.at(-1)] : [...simplify(pts.slice(0, at + 1), tol).slice(0, -1), ...simplify(pts.slice(at), tol)]
}

/** Track graph over way vertices; stops get inserted where they project onto the track. */
class Track {
  constructor(ways) {
    this.pos = new Map(); this.adj = new Map()
    for (const w of ways) for (let i = 1; i < w.length; i++) this.link(w[i - 1], w[i])
    // Bridge small mapping gaps between way ends (construction track meets running track). Costly, so only used when needed.
    const ends = ways.flatMap((w) => [w[0], w.at(-1)])
    for (const e of ends) for (const f of ends) { const d = metres(e, f); if (d > 0 && d < 60) this.link(e, f, d * 10 + 200) }
  }
  key(p) { const k = p[0].toFixed(7) + ',' + p[1].toFixed(7); if (!this.pos.has(k)) { this.pos.set(k, p); this.adj.set(k, new Map()) } return k }
  link(a, b, cost = metres(a, b)) {
    const i = this.key(a), j = this.key(b)
    if (i === j || this.adj.get(i).get(j) <= cost) return
    this.adj.get(i).set(j, cost); this.adj.get(j).set(i, cost)
  }
  snap(p) {
    const k = p[0].toFixed(7) + ',' + p[1].toFixed(7)
    if (this.pos.has(k)) return { key: k, off: 0 }
    let best = { off: Infinity }
    for (const [i, nb] of this.adj) for (const [j, cost] of nb) {
      if (i > j) continue
      const a = this.pos.get(i), b = this.pos.get(j)
      if (cost > metres(a, b) + 1) continue
      const q = project(p, a, b), off = metres(p, q)
      if (off < best.off) best = { off, q, a, b }
    }
    this.link(best.a, best.q); this.link(best.q, best.b)
    return { key: this.key(best.q), off: best.off }
  }
  path(from, to) {
    const dist = new Map([[from, 0]]), prev = new Map(), done = new Set()
    for (;;) {
      let u, d = Infinity
      for (const [k, v] of dist) if (!done.has(k) && v < d) { u = k; d = v }
      if (u === undefined) return null
      if (u === to) break
      done.add(u)
      for (const [v, c] of this.adj.get(u)) if (d + c < (dist.get(v) ?? Infinity)) { dist.set(v, d + c); prev.set(v, u) }
    }
    const out = [to]
    while (out[0] !== from) out.unshift(prev.get(out[0]))
    return out.map((k) => this.pos.get(k))
  }
}

// ---------------------------------------------------------------- build

const extra = readJson(path.join(RAW, 'osm-extra.json'))
const wikiData = readJson(path.join(RAW, 'wiki-stations.json')).stations
const relations = new Map([...readJson(path.join(RAW, 'osm-rail.json')).elements, ...extra.relations].map((r) => [r.id, r]))
const stopNodes = new Map(extra.stopNodes.map((n) => [n.id, n]))
const zhCsv = new Map(fs.readFileSync(path.join(RAW, 'zh.csv'), 'utf8').trim().split(/\r?\n/).slice(1).map((l) => l.split(',')).map(([, en, zh]) => [en.toLowerCase(), zh.replace(/\s|站$/g, '')])) // some rows read "大 士 西 路站"
zhCsv.set('south view', '南景') // zh.csv says 南山; OSM, Wikipedia and landtransportguru.net/south-view-station all say 南景
const log = []

const norm = (s) => slug((s ?? '').replace(/ - (East|West) Loop.*/, ''))
const lngLat = (e) => (e.center ? [e.center.lon, e.center.lat] : [e.lon, e.lat])
/** Best OSM point for a stop not listed in its route relation: exact ref first, then name. */
function osmPoint(code, name) {
  const refs = (p) => (p.tags?.ref ?? '').split(/[;/]/)
  const hit = extra.points.find((p) => refs(p).includes(code)) ?? extra.points.find((p) => norm(p.tags?.name) === slug(name))
  return hit && lngLat(hit)
}

const shapes = {}, platform = {} // platform[code] = [lng, lat] on the track
for (const b of BRANCHES) {
  const rels = b.osm.map((id) => relations.get(id))
  const ways = rels.flatMap((r) => r.members.filter((m) => m.type === 'way' && m.geometry && !/platform/.test(m.role)).map((m) => m.geometry.filter(Boolean).map((g) => [g.lon, g.lat])))
  if (b.ways) ways.push(...extra.ways.filter((w) => w.tags.ref === b.ways).map((w) => w.geometry.map((g) => [g.lon, g.lat])))
  const track = new Track(ways)
  const nodeFor = new Map()
  for (const r of rels) for (const m of r.members) if (m.type === 'node') { const t = stopNodes.get(m.ref)?.tags; if (t) nodeFor.set(norm(t['name:en'] ?? t.name), [m.lon, m.lat]) }
  const straightAt = b.straightFrom ? b.stops.findIndex((s) => s.code === b.straightFrom) : Infinity
  const keys = b.stops.map((s, i) => {
    const p = nodeFor.get(slug(s.name)) ?? osmPoint(s.code, s.name)
    if (!p) throw new Error(`No position for ${s.code} ${s.name}`)
    if (i > straightAt) { platform[s.code] ??= p; return null }
    const { key, off } = track.snap(p)
    if (off > 60) log.push(`${s.code} ${s.name}: OSM point ${Math.round(off)} m off track`)
    platform[s.code] ??= track.pos.get(key)
    return key
  })
  for (let i = 1; i < b.stops.length; i++) {
    const [a, c] = [b.stops[i - 1], b.stops[i]]
    let line = [platform[a.code], platform[c.code]]
    if (i <= straightAt) {
      const found = track.path(keys[i - 1], keys[i])
      if (found) line = found; else log.push(`${b.line} ${a.name} - ${c.name}: no track, straight line`)
    }
    shapes[`${b.line}:${slug(a.name)}:${slug(c.name)}`] = simplify(line).map(round)
  }
}

// Exits. LTA labels new stations by code ("CC30", "DT37 / TE31").
const nameByCode = new Map(BRANCHES.flatMap((b) => b.stops.map((s) => [s.code, s.name])))
const exits = {}
for (const f of readJson(path.join(RAW, 'exits.geojson')).features) {
  const raw = f.properties.STATION_NA.trim()
  const byRef = nameByCode.get(raw.split(' / ')[0])
  const id = slug(byRef ?? raw.replace(/ (MRT|LRT) STATION$/, ''))
  const [lng, lat] = f.geometry.coordinates
  ;(exits[id] ??= []).push({ code: f.properties.EXIT_CODE.replace(/^Exit\s+/i, ''), lat: +lat.toFixed(5), lng: +lng.toFixed(5), lrt: / LRT /.test(raw) })
}
function exitsFor(id) {
  const out = []
  for (const e of (exits[id] ?? []).sort((a, b) => a.lrt - b.lrt)) {
    const same = out.filter((o) => o.code === e.code)
    if (same.some((o) => metres([o.lng, o.lat], [e.lng, e.lat]) < 50)) continue // LTA lists some exits twice
    out.push({ code: e.lrt && same.length ? `LRT ${e.code}` : e.code, lat: e.lat, lng: e.lng })
  }
  return out.sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }))
}

const LABEL = { NSL: /North[–-]South|NSL|Branch line\]\]/i, EWL: /East[–-]West|EWL/i, CGL: /Changi Airport Branch/i, NEL: /North East/i, CCL: /Circle Line/i, DTL: /Downtown/i, TEL: /Thomson|TEL/i }
function dateOf(line, code, name) {
  if (openedOf[code]) return { opened: openedOf[code] }
  if (expectedOf[code]) return { expected: expectedOf[code] }
  const list = wikiData[name]?.opened ?? []
  const hit = list.find((o) => LABEL[line]?.test(o.label)) ?? (list.length === 1 && !list[0].label ? list[0] : undefined)
  return hit ? { opened: hit.date } : {}
}

const stations = new Map()
function addStop(line, code, name) {
  const id = slug(name)
  if (!stations.has(id)) stations.set(id, { id, name, stops: [] })
  const s = stations.get(id)
  if (!code || s.stops.some((x) => x.code === code)) return
  s.stops.push({ code, line, ...dateOf(line, code, name), ...(passedOf[code] && { passedFrom: passedOf[code] }), level: levelOf(line, code) })
}
for (const b of BRANCHES) for (const s of b.stops) addStop(b.line, s.code, s.name)
for (const f of FUTURE_STOPS) {
  addStop(f.line, f.code, f.name)
  if (f.code && !platform[f.code]) {
    const w = wikiData[f.name]?.coord
    platform[f.code] = osmPoint(f.code, f.name) ?? (w && [w[1], w[0]])
    if (!platform[f.code]) throw new Error(`No position for ${f.code}`)
  }
}

const out = [...stations.values()].map((s) => {
  const w = wikiData[s.name] ?? {}
  const open = s.stops.filter((x) => x.opened)
  // One point per line, then the middle: a fair centre for an interchange.
  const pts = (open.length ? open : s.stops).map((x) => platform[x.code])
  const mid = [0, 1].map((k) => pts.reduce((t, p) => t + p[k], 0) / pts.length)
  const zh = zhCsv.get(s.name.toLowerCase()) ?? w.listZh
  const ta = w.ta || w.listTa
  // Wikipedia: Malay system map keeps English names, bar the exceptions its infoboxes carry.
  const ms = w.ms
  if (zhCsv.has(s.name.toLowerCase()) && w.listZh && zh !== w.listZh) log.push(`${s.name}: zh.csv ${zh}, Wikipedia ${w.listZh}`)
  return {
    id: s.id, name: s.name, names: { ...(zh && { zh }), ...(ta && { ta }), ...(ms && { ms }) },
    lat: +mid[1].toFixed(5), lng: +mid[0].toFixed(5), stops: s.stops, exits: exitsFor(s.id),
    ...(DEPTH[s.name] && { depthM: DEPTH[s.name] }), ...(w.title && { wiki: w.title }),
  }
})

// How trains run, which the map sources do not say. See "Fields added for accuracy" in docs/DATA.md.
const RUNNING = {
  CCL: {
    apart: { promenade: [['esplanade', 'bayfront']] },
    shuttle: {
      from: ['dhoby-ghaut', 'bras-basah', 'esplanade'], to: 'stadium',
      note: 'Outside weekday rush hours, trains on the Dhoby Ghaut branch run only as far as Stadium. Change there for a train going the same way.',
      source: 'https://landtransportguru.net/circle-line-6-opening/',
    },
  },
  BPL: { apart: { 'bukit-panjang': [['petir', 'senja']] } },
  SKL: { apart: { sengkang: [['compassvale', 'ranggung', 'cheng-lim', 'renjong']] } },
  PGL: { apart: { punggol: [['cove', 'damai', 'sam-kee', 'soo-teck']] } },
}
const lines = LINES.map((l) => ({ ...l, branches: BRANCHES.filter((b) => b.line === l.id).map((b) => b.stops.map((s) => slug(s.name))), ...RUNNING[l.id] }))
const future = FUTURE_STOPS.map((f) => ({ line: f.line, ...(f.code && { code: f.code }), afterStation: slug(f.after), ...(f.before && { beforeStation: slug(f.before) }), station: slug(f.name), ...(f.expected && { expected: f.expected }) }))

const rows = (a) => '[\n' + a.map((x) => '  ' + JSON.stringify(x)).join(',\n') + '\n]\n'
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(path.join(OUT, 'lines.json'), JSON.stringify(lines, null, 2).replace(/\[\s+("[^\]]*?")\s+\]/g, (_, m) => '[' + m.replace(/\s*\n\s*/g, ' ') + ']') + '\n')
fs.writeFileSync(path.join(OUT, 'stations.json'), rows(out))
fs.writeFileSync(path.join(OUT, 'shapes.json'), '{\n' + Object.entries(shapes).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n')
fs.writeFileSync(path.join(OUT, 'future-stops.json'), rows(future))
const unused = Object.keys(exits).filter((id) => !stations.has(id))
if (unused.length) log.push('LTA exits with no station: ' + unused.join(', '))
console.log(`${lines.length} lines, ${out.length} stations, ${Object.keys(shapes).length} shapes, ${future.length} future stops`)
for (const l of log) console.log('note:', l)
