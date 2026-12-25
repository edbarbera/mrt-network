import { polar, type P } from "@/engine/polyline";
import type { Diagram, DiagramPath } from "@/engine/diagram";

/**
 * The Loop: an original diagram of Singapore's network.
 *
 * In July 2026 the Circle Line closed into a ring of exactly thirty stations, so here it is a clock face:
 * one station every 12 degrees, Bishan at noon. At that spacing Buona Vista and Paya Lebar fall on the same
 * latitude, HarbourFront mirrors Marina Bay, and Caldecott mirrors Serangoon. Every other line is drawn from
 * those coincidences: straight at 45 degree steps inside the ring, radial or concentric outside it.
 * One unit is one hundredth of the ring's radius. y grows downwards.
 */
const RING = ["bishan", "lorong-chuan", "serangoon", "bartley", "tai-seng", "macpherson", "paya-lebar", "dakota", "mountbatten",
  "stadium", "nicoll-highway", "promenade", "bayfront", "marina-bay", "prince-edward-road", "cantonment", "keppel", "harbourfront",
  "telok-blangah", "labrador-park", "pasir-panjang", "haw-par-villa", "kent-ridge", "one-north", "buona-vista", "holland-village",
  "farrer-road", "botanic-gardens", "caldecott", "marymount"];

const at: Record<string, P> = {};
RING.forEach((id, i) => { at[id] = polar(i * 12, 100); });
const put = (id: string, x: number, y: number) => { at[id] = [x, y]; };
const along = (ids: string[], a: P, b: P, from = 0, to = 1) =>
  ids.forEach((id, i) => {
    const t = ids.length === 1 ? from : from + ((to - from) * i) / (ids.length - 1);
    at[id] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  });
const sweep = (ids: string[], r: number, a: number, b: number) =>
  ids.forEach((id, i) => { at[id] = polar(a + ((b - a) * i) / Math.max(1, ids.length - 1), r); });

/** Radii of the concentric outer lines: north-west, far west, west inner, far east, east coast. */
const NW = 182, WEST = 216, HILL = 142, EAST = 205, COAST = 145;
const deg = (sin: number) => (Math.asin(sin) * 180) / Math.PI;
const BV = at["buona-vista"], PL = at["paya-lebar"], MB = at["marina-bay"], CD = at["caldecott"], SR = at["serangoon"], HF = at["harbourfront"];

// Inside the ring
along(["braddell", "toa-payoh", "novena", "newton"], [0, -89], [0, -56]);
put("orchard", -18.8, -37.2); put("somerset", -6.4, -24.4 + 0.8); put("dhoby-ghaut", 6, -11.2);
put("city-hall", MB[0], 23.5); put("raffles-place", MB[0], 38.7);
along(["commonwealth", "queenstown", "redhill", "tiong-bahru"], BV, [-25.5, 38.7], 0.2, 0.8);
put("outram-park", -12, 38.7); put("tanjong-pagar", 27, 38.7);
put("bugis", 60.1, 4.1); along(["lavender", "kallang", "aljunied"], [60.1, 4.1], PL, 0.25, 0.75);
put("chinatown", 2.3, 24.4); put("clarke-quay", 6, 6);
put("little-india", 16, -40); put("farrer-park", 24.4, -48.4); put("boon-keng", 33, -57);
put("potong-pasir", 40.7, -69.5); put("woodleigh", 40.7, -80.5);
put("stevens", -40.7, -62.8); put("napier", -34, -52.4); put("orchard-boulevard", -26.4, -44.8);
put("great-world", -18.8, -13); put("havelock", -18.8, 9); put("maxwell", 4, 54.7); put("shenton-way", 20, 70.7);
put("rochor", 42, -14); put("downtown", 33.5, 55.6); put("telok-ayer", 21.5, 43.6 + 0.4);
put("fort-canning", -8, 8); put("bencoolen", 21.5, -17.5); put("jalan-besar", 38, -34); put("bendemeer", 49, -45);
put("geylang-bahru", 62, -50); put("mattar", 74, -50);
put("bras-basah", 32, 0.8); put("esplanade", 60, 38);

// Outside: north and west
const JE = 270 + deg(-BV[1] / NW), TURN = 270 + deg(-BV[1] / WEST);
along(["ang-mo-kio", "yio-chu-kang", "khatib"], [0, -118], [0, -154]);
sweep(["yishun", "canberra", "sembawang", "admiralty", "woodlands"], NW, 355, 336);
sweep(["woodlands", "marsiling", "kranji", "yew-tee", "choa-chu-kang", "bukit-gombak", "bukit-batok", "jurong-east"], NW, 336, JE);
along(["upper-thomson", "bright-hill", "mayflower", "lentor", "springleaf", "woodlands-south"], polar(336, 111.5), polar(336, 170.5));
at["woodlands-north"] = polar(336, 199);
put("dover", -123, BV[1]); put("clementi", -151, BV[1]); put("chinese-garden", -198, BV[1]);
sweep(["lakeside", "boon-lay", "pioneer", "joo-koon", "gul-circle", "tuas-crescent", "tuas-west-road", "tuas-link"], WEST, 268, 226);
along(["tan-kah-kee", "sixth-avenue", "king-albert-park"], polar(324, 111.5), polar(324, 131));
sweep(["beauty-world", "hume", "hillview", "cashew", "bukit-panjang"], HILL, 317, 294);

// Outside: south and east
put("marina-south-pier", MB[0], 113);
put("gardens-by-the-bay", 57, 107.7);
sweep(["tanjong-rhu", "katong-park", "tanjong-katong", "marine-parade", "marine-terrace"], COAST, 144, 121.5);
const SHORE = COAST * Math.sin((28.2 * Math.PI) / 180);
along(["siglap", "bayshore", "bedok-south"], [144, SHORE], [177, SHORE]);
at["sungei-bedok"] = polar(90 + deg(SHORE / EAST), EAST);
along(["eunos", "kembangan", "bedok", "tanah-merah"], [110.5, PL[1]], [156, PL[1]]);
const TX = 173;
put("simei", TX, -53); put("tampines", TX, -75); put("pasir-ris", TX, -101);
put("ubi", 98.6, -62); put("kaki-bukit", 115, -75); put("bedok-north", 129.5, -75); put("bedok-reservoir", 144, -75); put("tampines-west", 158.5, -75);
at["tampines-east"] = polar(73.5, EAST); at["upper-changi"] = polar(80.5, EAST); at["expo"] = polar(87.8, EAST); at["xilin"] = polar(98.5, EAST);
put("changi-airport", 232, at["expo"][1]);
along(["kovan", "hougang", "buangkok", "sengkang"], polar(24, 116), polar(24, 168));
at["punggol"] = polar(24, 212); at["punggol-coast"] = polar(24, 233);

/** LRT loops hang off their hub as petals. */
function petal(hub: string, ids: string[], r: number, side: 1 | -1, spin: 1 | -1, axis = 24) {
  const h = at[hub], a = ((axis + 90 * side) * Math.PI) / 180;
  const c: P = [h[0] + r * Math.sin(a), h[1] - r * Math.cos(a)];
  const start = Math.atan2(h[1] - c[1], h[0] - c[0]);
  const spot = (i: number): P => {
    const t = start + (spin * i * 2 * Math.PI) / (ids.length + 1);
    return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
  };
  ids.forEach((id, i) => { at[id] = spot(i + 1); });
  return { c, r };
}
const petals: Record<string, { c: P; r: number }> = {
  skWest: petal("sengkang", ["cheng-lim", "farmway", "kupang", "thanggam", "fernvale", "layar", "tongkang", "renjong"], 17, -1, -1),
  skEast: petal("sengkang", ["compassvale", "rumbia", "bakau", "kangkar", "ranggung"], 14, 1, -1),
  pgWest: petal("punggol", ["sam-kee", "teck-lee", "punggol-point", "samudera", "nibong", "sumang", "soo-teck"], 16, -1, 1),
  pgEast: petal("punggol", ["cove", "meridian", "coral-edge", "riviera", "kadaloor", "oasis", "damai"], 16, 1, 1),
  bp: petal("bukit-panjang", ["petir", "pending", "bangkit", "fajar", "segar", "jelapang", "senja"], 11, -1, 1, 335),
};
along(["south-view", "keat-hong", "teck-whye", "phoenix"], at["choa-chu-kang"], at["bukit-panjang"], 0.2, 0.8);

// A few anchors so the lines still to come sit sensibly; the rest are interpolated.
put("tengah", -208, -92); put("bahar-junction", -226, -56); put("jurong-pier", -226, 92); put("peng-kang-hill", -220, -118);
put("jurong-town-hall", -186, -4); put("pandan-reservoir", -172, 20); put("aviation-park", 226, -108); put("bukit-batok-west", -200, -58);
put("jurong-lake-district", -168, -10); put("turf-city", -88, -106); put("west-coast", -158, 12);

const v = (x: number, y: number, r = 8): DiagramPath[number] => ({ via: [x, y], r });
const arcTo = (id: string, p?: P): DiagramPath[number] => ({ id, arc: true, at: p });
const s = (...ids: string[]): DiagramPath => ids.map((id) => ({ id }));

const paths: Record<string, DiagramPath[]> = {
  CCL: [
    [{ id: RING[0] }, ...RING.slice(1).map((id) => arcTo(id)), arcTo(RING[0])],
    [{ id: "dhoby-ghaut" }, v(20, -11.2), { id: "bras-basah" }, v(60, 28.8), { id: "esplanade" }, v(60, 52.6), { id: "promenade" }],
  ],
  NSL: [[
    { id: "jurong-east" }, ...["bukit-batok", "bukit-gombak", "choa-chu-kang", "yew-tee", "kranji", "marsiling", "woodlands", "admiralty", "sembawang", "canberra", "yishun"].map((id) => arcTo(id)),
    { via: [0, -NW], r: 14, arc: true }, ...s("khatib", "yio-chu-kang", "ang-mo-kio", "bishan", "braddell", "toa-payoh", "novena", "newton"),
    v(0, -56, 5), { id: "orchard" }, v(-18.8, -37.2, 5), ...s("somerset", "dhoby-ghaut", "city-hall", "raffles-place", "marina-bay", "marina-south-pier"),
  ]],
  EWL: [[
    ...s("pasir-ris", "tampines", "simei"), v(TX, PL[1], 14), ...s("tanah-merah", "bedok", "kembangan", "eunos", "paya-lebar", "aljunied", "kallang", "lavender", "bugis"),
    { id: "city-hall", at: [MB[0] + 3, 21.2] }, { id: "raffles-place", at: [MB[0] + 3, 35] }, v(MB[0] + 3, 38.7, 4), ...s("tanjong-pagar", "outram-park"), v(-25.5, 38.7, 8),
    ...s("tiong-bahru", "redhill", "queenstown", "commonwealth", "buona-vista", "dover", "clementi", "jurong-east", "chinese-garden"),
    { via: polar(TURN, WEST), r: 12 }, ...["lakeside", "boon-lay", "pioneer", "joo-koon", "gul-circle", "tuas-crescent", "tuas-west-road", "tuas-link"].map((id) => arcTo(id)),
  ]],
  CGL: [[{ id: "tanah-merah" }, v(164, PL[1], 6), v(164 + (at.expo[1] - PL[1]), at.expo[1], 8), { id: "expo" }, { id: "changi-airport" }]],
  NEL: [[
    { id: "harbourfront" }, v(HF[0], 67.4), ...s("outram-park", "chinatown"), v(6, 20.7, 5), ...s("clarke-quay", "dhoby-ghaut"), v(6, -30, 8),
    ...s("little-india", "farrer-park", "boon-keng"), v(SR[0], -64.7, 6), ...s("potong-pasir", "woodleigh", "serangoon", "kovan", "hougang", "buangkok", "sengkang", "punggol", "punggol-coast"),
  ]],
  DTL: [[
    { id: "bukit-panjang" }, ...["cashew", "hillview", "hume", "beauty-world"].map((id) => arcTo(id)), { via: polar(324, HILL), r: 8, arc: true },
    ...s("king-albert-park", "sixth-avenue", "tan-kah-kee", "botanic-gardens"), { id: "stevens" }, v(-33.9, -56, 7), ...s("newton", "little-india", "rochor", "bugis"),
    v(74.3, 18.3, 10), { id: "promenade", at: polar(132, 96.8) }, { id: "bayfront", at: polar(144, 96.8), arc: true }, ...s("downtown", "telok-ayer", "chinatown"),
    v(-8, 14.1, 5), v(-8, 12, 5), { id: "fort-canning" }, v(-8, 6, 6), v(-4, 2, 6), ...s("bencoolen", "jalan-besar", "bendemeer"), v(54, -50, 7),
    ...s("geylang-bahru", "mattar", "macpherson", "ubi"), v(111.6, -75, 8), ...s("kaki-bukit", "bedok-north", "bedok-reservoir", "tampines-west", "tampines"),
    v(Math.sqrt(EAST * EAST - 75 * 75), -75, 12), ...["tampines-east", "upper-changi", "expo", "xilin", "sungei-bedok"].map((id) => arcTo(id)),
  ]],
  TEL: [[
    ...s("woodlands-north", "woodlands", "woodlands-south", "springleaf", "lentor", "mayflower", "bright-hill", "upper-thomson", "caldecott", "stevens"),
    v(CD[0], -59.1, 5), ...s("napier", "orchard-boulevard", "orchard", "great-world", "havelock"), v(-18.8, 31.9, 8),
    ...s("outram-park", "maxwell", "shenton-way", "marina-bay", "gardens-by-the-bay"), v(74.1, 124.8, 13),
    ...["tanjong-rhu", "katong-park", "tanjong-katong", "marine-parade", "marine-terrace"].map((id) => arcTo(id)), { via: polar(118.2, COAST), r: 9, arc: true },
    ...s("siglap", "bayshore", "bedok-south", "sungei-bedok"),
  ]],
};

export const diagram: Diagram = { at, paths, rounds: Object.values(petals), centre: { lat: 1.3205, lng: 103.8395 }, scale: 9.6 };
