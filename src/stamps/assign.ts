import { MOTIFS, type Inks, type MotifId } from "./motifs";

/** Flat gravure ink sets. g ground, a + b working inks, c accent, k key, w paper. */
export const PALETTES = {
  lagoon: { g: "#86cdc4", a: "#0e7078", b: "#f0ae35", c: "#e04a2e", k: "#14303d", w: "#fcf7e8" },
  mango: { g: "#f5b942", a: "#c93f27", b: "#1f7a74", c: "#ffe08a", k: "#3a1c22", w: "#fff9e8" },
  orchid: { g: "#f2b5c3", a: "#b02667", b: "#4f8a52", c: "#f6c235", k: "#3d1538", w: "#fff6f0" },
  sky: { g: "#a4d1ea", a: "#1d5fa0", b: "#f07f3a", c: "#f8d048", k: "#132a4c", w: "#fbfaf0" },
  lime: { g: "#cad763", a: "#2f7d46", b: "#e3662f", c: "#ffd23e", k: "#173325", w: "#fbfbe6" },
  clay: { g: "#ecc79a", a: "#a8432c", b: "#3f7f86", c: "#f0a02f", k: "#38201a", w: "#fdf6e6" },
  jade: { g: "#a3d7b1", a: "#11735c", b: "#ecb93d", c: "#e2553f", k: "#0f3330", w: "#f9f9ea" },
  dusk: { g: "#f09a78", a: "#7a2f6b", b: "#f8c95c", c: "#ffe3b8", k: "#2b1a45", w: "#fff5e6" },
  slate: { g: "#b3c5d0", a: "#3c5a78", b: "#dda53a", c: "#d5452f", k: "#1c2735", w: "#f8f7ee" },
  night: { g: "#24467a", a: "#4d9fbd", b: "#f2b13c", c: "#ef6a45", k: "#0d1c38", w: "#f7f1da" },
  coral: { g: "#f47c5d", a: "#0f6a73", b: "#fbd27a", c: "#ffeeb8", k: "#2e1b2c", w: "#fff6e6" },
  olive: { g: "#d6cb8c", a: "#6b7a2b", b: "#c9562b", c: "#f1b630", k: "#2e3018", w: "#fbf8e4" },
  plum: { g: "#c9b3da", a: "#5e3a8c", b: "#e98b3a", c: "#f7d552", k: "#2a1a45", w: "#faf5ee" },
  rose: { g: "#f7c4ae", a: "#c8354a", b: "#2f7f8c", c: "#f6b93b", k: "#39182a", w: "#fff7ee" },
} satisfies Record<string, Inks>;
export type PaletteId = keyof typeof PALETTES;

/** motif, ink set, then "f" to mirror the drawing or a number to pick a variant (block numerals) */
type Pick = [MotifId, PaletteId, ("f" | number)?];

/** Why each station gets its picture is noted wherever it is not obvious from the name. */
const PICKS: Record<string, Pick> = {
  // North South
  "jurong-east": ["books", "slate"], // Jurong Regional Library
  "bukit-batok": ["mast", "coral"], // hilltop TV transmitter
  "bukit-gombak": ["quarry", "jade"], // Little Guilin
  brickland: ["factory", "coral"], // brickworks
  "choa-chu-kang": ["rooster", "mango"], // village farms
  "yew-tee": ["tanks", "slate"], // name: oil ponds
  "sungei-kadut": ["factory", "slate"], // timber mills
  kranji: ["horses", "olive"], // racecourse
  marsiling: ["mangrove", "lagoon"], // shore of the strait
  woodlands: ["bridge", "jade"], // the Causeway
  admiralty: ["cannon", "olive"], // naval base
  sembawang: ["port", "lagoon"], // shipyard
  canberra: ["liner", "sky"], // HMAS Canberra
  yishun: ["rubber", "olive"], // Lim Nee Soon, rubber planter
  khatib: ["reservoir", "dusk"], // Lower Seletar
  "yio-chu-kang": ["arches", "sky"], // polytechnic
  "ang-mo-kio": ["voiddeck", "rose"],
  bishan: ["otter", "clay"], // the park's otter family
  braddell: ["hdb", "sky", 0],
  "toa-payoh": ["dragon", "lagoon"], // the 1979 playground
  novena: ["church", "sky"], // Novena Church
  newton: ["satay", "mango"], // Newton food centre
  orchard: ["nutmeg", "lime"], // nutmeg plantations
  somerset: ["escalator", "plum"], // shopping
  "dhoby-ghaut": ["cinema", "night"], // the Cathay
  "city-hall": ["clocktower", "dusk"], // Victoria Theatre
  "raffles-place": ["towers", "sky"],
  "marina-bay": ["bridge", "dusk"],
  "marina-south-pier": ["liner", "coral"], // cruise terminal
  // East West
  "pasir-ris": ["mangrove", "jade"], // boardwalk
  tampines: ["bicycle", "jade"], // cycling town
  simei: ["garland", "rose"], // named for the four beauties
  "tanah-merah": ["quarry", "clay"], // name: red cliffs
  bedok: ["satay", "clay"], // hawker centre
  kembangan: ["angsana", "lime"], // name: to bloom, expand
  eunos: ["kampong", "olive"], // Kampong Eunos
  "paya-lebar": ["mangrove", "dusk"], // name: wide swamp
  aljunied: ["mosque", "jade"], // Syed Omar Aljunied
  kallang: ["tower", "dusk"], // first civil airport
  lavender: ["orchid", "plum"], // street of flower farms
  bugis: ["bumboat", "lagoon", "f"], // Bugis seafarers
  "tanjong-pagar": ["port", "coral"],
  "outram-park": ["microscope", "rose"], // hospital campus
  "tiong-bahru": ["kingfisher", "mango"], // songbird corner
  redhill: ["swordfish", "rose"], // the legend
  queenstown: ["books", "mango"], // first branch library
  commonwealth: ["hdb", "rose", 3],
  "buona-vista": ["kite", "lime"], // name: good view
  dover: ["exam", "sky"], // polytechnic
  clementi: ["train", "sky"], // old Jurong railway
  "chinese-garden": ["pagoda", "jade"],
  lakeside: ["reservoir", "sky"],
  "boon-lay": ["hornbill", "coral"], // Jurong Bird Park
  pioneer: ["factory", "mango"],
  "joo-koon": ["tanks", "mango"],
  "gul-circle": ["port", "slate"],
  "tuas-crescent": ["factory", "slate", "f"],
  "tuas-west-road": ["fish", "lagoon"], // name: a way of fishing
  "tuas-link": ["bridge", "coral"], // Second Link
  expo: ["escalator", "slate"],
  "changi-airport": ["tower", "sky"],
  // North East
  harbourfront: ["lighthouse", "coral"],
  chinatown: ["lantern", "coral"],
  "clarke-quay": ["bumboat", "coral"],
  "little-india": ["gopuram", "sky"],
  "farrer-park": ["horses", "clay", "f"], // first racecourse
  "boon-keng": ["hdb", "mango", 1],
  "potong-pasir": ["arches", "jade"], // St Andrew's Village
  woodleigh: ["owl", "plum"], // birds of Bidadari
  serangoon: ["heron", "coral"], // burong ranggong, a stork
  kovan: ["kopi", "mango"],
  hougang: ["temple", "mango"], // Tou Mu Kung
  buangkok: ["kampong", "dusk"], // last kampong on the island
  sengkang: ["fish", "rose"], // name: prosperous harbour
  punggol: ["durian", "lime"], // name: sticks thrown at fruit
  "punggol-coast": ["umbrella", "sky"],
  // Circle
  promenade: ["wheel", "dusk"], // the Flyer
  "nicoll-highway": ["bridge", "sky"], // Merdeka Bridge
  stadium: ["stadium", "night"],
  mountbatten: ["swimmer", "lagoon"], // swimming complexes
  dakota: ["tail", "coral"], // the DC-3
  macpherson: ["tbm", "clay"],
  "tai-seng": ["factory", "mango", "f"],
  bartley: ["exam", "rose"], // schools
  "lorong-chuan": ["kingfisher", "lime"],
  marymount: ["church", "rose"], // Marymount Convent
  caldecott: ["mast", "night"], // broadcasting hill
  "bukit-brown": ["banyan", "dusk"], // the old cemetery
  "botanic-gardens": ["orchid", "orchid"],
  "farrer-road": ["hdb", "lagoon", 4],
  "holland-village": ["kopi", "coral"],
  "one-north": ["microscope", "jade"], // Biopolis
  "kent-ridge": ["arches", "plum"], // university
  "haw-par-villa": ["tiger", "plum"], // Tiger Balm Gardens
  "pasir-panjang": ["umbrella", "coral"], // name: long beach
  "labrador-park": ["cannon", "clay"], // coastal battery
  "telok-blangah": ["monkey", "olive"], // Southern Ridges
  keppel: ["port", "slate", "f"],
  cantonment: ["train", "lagoon"], // old railway terminus
  "prince-edward-road": ["exam", "mango"], // first polytechnic
  bayfront: ["supertrees", "night"],
  "bras-basah": ["books", "jade"], // booksellers
  esplanade: ["durian", "mango"], // the theatres' nickname
  // Downtown
  "bukit-panjang": ["lrt", "sky"],
  cashew: ["nutmeg", "olive"],
  hillview: ["monkey", "clay", "f"], // edge of Bukit Timah
  hume: ["factory", "coral", "f"], // Hume pipe works
  "beauty-world": ["cinema", "dusk"], // amusement park
  "king-albert-park": ["train", "slate"], // rail corridor
  "sixth-avenue": ["angsana", "jade"],
  "tan-kah-kee": ["clocktower", "sky"], // Hwa Chong
  stevens: ["exam", "lime"], // schools
  rochor: ["hdb", "mango", 5], // painted Rochor Centre
  downtown: ["towers", "dusk"],
  "telok-ayer": ["temple", "coral"], // Thian Hock Keng
  "fort-canning": ["cannon", "sky", "f"],
  bencoolen: ["pepper", "lime"], // Bengkulu, pepper port
  "jalan-besar": ["shophouses", "sky"],
  bendemeer: ["pagoda", "rose"], // Whampoa's garden
  "geylang-bahru": ["voiddeck", "sky"],
  mattar: ["chess", "clay"],
  ubi: ["pepper", "olive", "f"], // name: tapioca, kitchen gardens
  "kaki-bukit": ["quarry", "slate", "f"], // name: foot of the hill
  "bedok-north": ["voiddeck", "slate"],
  "bedok-reservoir": ["reservoir", "jade", "f"],
  "tampines-west": ["lantern", "mango"],
  "tampines-east": ["banyan", "jade"], // tempinis trees
  "upper-changi": ["tail", "sky"],
  xilin: ["angsana", "sky"], // name: joyful wood
  "sungei-bedok": ["heron", "jade", "f"],
  // Thomson-East Coast
  "woodlands-north": ["train", "coral"], // rail link to Johor Bahru
  "woodlands-south": ["voiddeck", "jade"],
  springleaf: ["kingfisher", "coral", "f"], // nature park
  lentor: ["owl", "night"],
  mayflower: ["conservatory", "lime"], // streets named for flowers
  "bright-hill": ["temple", "lagoon"], // Kong Meng San
  "upper-thomson": ["monkey", "lime"], // MacRitchie forest
  "mount-pleasant": ["arches", "clay"],
  napier: ["banyan", "olive", "f"],
  "orchard-boulevard": ["angsana", "lime", "f"],
  "great-world": ["wheel", "night"], // Great World amusement park
  havelock: ["shophouses", "lagoon"],
  maxwell: ["satay", "rose", "f"], // Maxwell food centre
  "shenton-way": ["towers", "coral"],
  "marina-south": ["kite", "coral"], // kite flyers
  "gardens-by-the-bay": ["conservatory", "sky"],
  "founders-memorial": ["arches", "jade"],
  "tanjong-rhu": ["bumboat", "sky"], // boatyards
  "katong-park": ["cannon", "coral"], // Fort Tanjong Katong
  "tanjong-katong": ["tiles", "rose"], // Peranakan houses
  "marine-parade": ["umbrella", "lagoon"],
  "marine-terrace": ["bicycle", "mango"], // East Coast Park
  siglap: ["fish", "coral"], // fishing village
  bayshore: ["shell", "sky"],
  "bedok-south": ["kampong", "lime"],
  // Bukit Panjang LRT
  "south-view": ["hdb", "rose", 2],
  "keat-hong": ["voiddeck", "sky", "f"],
  "teck-whye": ["kite", "mango"],
  phoenix: ["rooster", "rose"],
  petir: ["mast", "plum"], // name: lightning
  pending: ["tiles", "orchid"], // name: an ornamental buckle
  bangkit: ["kite", "sky"], // name: rise
  fajar: ["reservoir", "dusk", "f"], // name: dawn
  segar: ["conservatory", "plum"], // name: fresh
  jelapang: ["kampong", "olive", "f"], // name: rice barn
  senja: ["heron", "dusk"], // name: dusk
  // Sengkang LRT
  compassvale: ["lighthouse", "night"],
  rumbia: ["kampong", "lime", "f"], // name: sago palm thatch
  bakau: ["mangrove", "jade", "f"], // name: mangrove
  kangkar: ["fish", "sky"], // old fishing port
  ranggung: ["heron", "sky"], // the stork again
  "cheng-lim": ["bicycle", "lagoon"],
  farmway: ["rooster", "lagoon"],
  kupang: ["shell", "rose"], // name: mussel
  thanggam: ["gopuram", "mango"], // name: gold, in Tamil
  fernvale: ["orchid", "lime"],
  layar: ["liner", "lagoon"], // name: sail
  tongkang: ["bumboat", "coral", "f"], // name: a lighter
  renjong: ["swimmer", "sky"],
  // Punggol LRT
  cove: ["shell", "lagoon"],
  meridian: ["lighthouse", "lagoon"],
  "coral-edge": ["fish", "coral", "f"],
  riviera: ["umbrella", "lagoon", "f"],
  kadaloor: ["gopuram", "lagoon"], // name: seaside town, in Tamil
  oasis: ["heron", "jade"],
  damai: ["reservoir", "jade"], // name: peace
  "sam-kee": ["rooster", "mango", "f"], // farm lane
  "teck-lee": ["microscope", "sky"],
  "punggol-point": ["bumboat", "sky", "f"], // the jetty
  samudera: ["swordfish", "coral"], // name: ocean
  nibong: ["kampong", "dusk", "f"], // name: a palm
  sumang: ["bicycle", "rose"],
  "soo-teck": ["bridge", "jade", "f"],
  // Jurong Region (building)
  "choa-chu-kang-west": ["voiddeck", "jade", "f"],
  tengah: ["hornbill", "lime"], // forest town
  "hong-kah": ["pepper", "jade"],
  corporation: ["factory", "coral"], // Jurong Town Corporation
  "jurong-west": ["swimmer", "jade"],
  "bahar-junction": ["lrt", "rose"],
  enterprise: ["tbm", "slate"],
  tukang: ["tiles", "sky"], // name: craftsman
  "jurong-hill": ["kingfisher", "lime"], // bird park hill
  "jurong-pier": ["port", "coral", "f"],
  "tengah-plantation": ["rubber", "lime"],
  "tengah-park": ["angsana", "jade", "f"],
  "bukit-batok-west": ["quarry", "sky"],
  "toh-guan": ["lantern", "rose"],
  "jurong-town-hall": ["clocktower", "clay"], // the hall's clock tower
  "pandan-reservoir": ["reservoir", "sky", "f"],
  "gek-poh": ["chess", "plum"],
  tawas: ["microscope", "plum"], // name: alum
  "nanyang-gateway": ["arches", "sky", "f"],
  "nanyang-crescent": ["exam", "mango", "f"],
  "peng-kang-hill": ["tiger", "lime"],
  // Cross Island (building)
  "changi-terminal-5": ["tail", "plum"],
  "aviation-park": ["tower", "mango"],
  loyang: ["tanks", "coral"], // offshore supply base
  "pasir-ris-east": ["umbrella", "sky", "f"],
  "tampines-north": ["conservatory", "orchid"],
  defu: ["factory", "mango"],
  "serangoon-north": ["books", "plum"],
  tavistock: ["chess", "slate"],
  "teck-ghee": ["kopi", "jade"],
  "turf-city": ["horses", "rose"], // old Bukit Timah racecourse
  maju: ["exam", "rose", "f"],
  "west-coast": ["kite", "coral", "f"], // kites in the park
  "jurong-lake-district": ["otter", "mango"],
  elias: ["shell", "orchid"],
};

export type StampArt = { motif: MotifId; inks: PaletteId; variant?: number; flip?: boolean };

/** Small stable hash, so an unknown station always prints the same stamp. */
export const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
};

/** Motifs that make sense in any city, for stations nobody has drawn for yet. */
const ANYWHERE: MotifId[] = [
  "kopi", "lighthouse", "church", "clocktower", "arches", "books", "tiles", "bridge", "bicycle", "escalator", "exam", "cinema",
  "chess", "fish", "shell", "heron", "conservatory", "towers", "wheel", "train", "kite", "rooster", "mast", "liner", "owl",
  "swimmer", "factory", "reservoir", "umbrella", "tbm", "kingfisher", "otter", "port",
];

/** The art for a station. `avoid` lets a caller keep fallback stamps unlike their neighbours. */
export function stampArt(id: string, avoid: MotifId[] = []): StampArt {
  const p = Object.hasOwn(PICKS, id) ? PICKS[id] : undefined;
  if (p) return { motif: p[0], inks: p[1], ...(p[2] === "f" ? { flip: true } : p[2] !== undefined ? { variant: p[2] } : {}) };
  const h = hash(id);
  let i = h % ANYWHERE.length;
  for (let n = 0; n < ANYWHERE.length && avoid.includes(ANYWHERE[i]!); n++) i = (i + 1) % ANYWHERE.length;
  const m = ANYWHERE[i]!;
  const sets = MOTIFS[m].inks.split(" ") as PaletteId[];
  return { motif: m, inks: sets[(h >>> 8) % sets.length]!, flip: ((h >>> 16) & 1) === 1 };
}
export const isDrawn = (id: string) => Object.hasOwn(PICKS, id);
