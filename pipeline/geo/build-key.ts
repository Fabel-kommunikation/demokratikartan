/**
 * Bygger översättningsnyckeln RegSO 2020 → RegSO 2025.
 *
 * Metod (se docs/regso-nyckel.md):
 * 1. Lägg DeSO 2018 över DeSO 2025 (mapshaper -union, SWEREF 99 TM). Varje bit
 *    vet sin DeSO 2018, RegSO 2020, DeSO 2025 och RegSO 2025.
 * 2. Fördela befolkningen på bitarna så att summan per DeSO 2018 blir
 *    folkmängden 2023 (sista året på gamla indelningen) och summan per DeSO 2025
 *    blir folkmängden 2024 (första året på nya). Det görs med iterativ
 *    proportionell anpassning (IPF) med bitens yta som startvärde. Då hamnar
 *    obebodda ytor som bytt område (gränser som justerats efter vägar och vatten)
 *    nära noll, medan verkliga flyttar av bostadsområden får rätt vikt.
 * 3. Summera per par (RegSO 2020, RegSO 2025).
 * 4. De flesta RegSO har samma kod och samma DeSO-områden i båda versionerna
 *    (DeSO har bara delats inom området, t.ex. 1280C1170 → 1280C1171 + 1280C1172,
 *    eller bytt bokstav). Gränserna har också justerats efter vägar och vatten,
 *    vilket ger små ytskillnader utan att någon flyttat. För dessa områden
 *    används kod-mot-kod (andel 1). Överlägget används bara för områden där
 *    uppsättningen DeSO faktiskt ändrats, och för områden som lämnat ifrån sig
 *    DeSO till dem. Valideringen i docs/regso-nyckel.md visar att detta ger
 *    bättre resultat än att använda överlägget överallt.
 *
 * Utdata: data/nycklar/regso2020_regso2025.csv.
 * Körning: npm run geo:key   (sällan, bara när SCB ändrar indelningen)
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { wfsLayer, CACHE_DIR } from "../lib/wfs";
import { getData, getMetadata, regionCode } from "../lib/pxweb";
import { ipf } from "../lib/ipf";

const d18File = await wfsLayer("DeSO_2018");
const d25File = await wfsLayer("DeSO_2025");

// Folkmängd per DeSO: 2023 på DeSO 2018, 2024 på DeSO 2025
const meta = await getMetadata("TAB6574");
const isDeso2018 = (c: string) => /^\d{4}[ABC]\d{4}$/.test(c);
const regions = meta.dimensions.Region.codes.filter((c) => isDeso2018(c) || regionCode.isDeso2025(c));
const pop = await getData("TAB6574", {
  Region: regions,
  Alder: ["totalt"],
  Kon: ["1+2"],
  ContentsCode: ["000007Y7"],
  Tid: ["2023", "2024"],
});
const pop18 = new Map<string, number>();
const pop25 = new Map<string, number>();
for (const r of pop.rows) {
  if (r.value === null) continue;
  if (isDeso2018(r.keys.Region) && r.keys.Tid === "2023") pop18.set(r.keys.Region, r.value);
  if (regionCode.isDeso2025(r.keys.Region) && r.keys.Tid === "2024") pop25.set(regionCode.strip(r.keys.Region), r.value);
}

const piecesFile = join(CACHE_DIR, "deso2018_x_deso2025.csv");
execFileSync(
  resolve("node_modules/.bin/mapshaper"),
  [
    "-i", d18File, d25File, "combine-files",
    "-rename-layers", "d18,d25",
    "-each", "a18=desokod, r20=regsokod", "target=d18",
    "-filter-fields", "a18,r20", "target=d18",
    "-each", "a25=desokod, r25=regsokod", "target=d25",
    "-filter-fields", "a25,r25", "target=d25",
    "-proj", "EPSG:3006", "target=d18,d25",
    "-union", "target=d18,d25", "fields=a18,r20,a25,r25", "name=u",
    "-each", "area=this.area",
    "-o", piecesFile, "format=csv",
  ],
  { stdio: ["ignore", "ignore", "inherit"] },
);

type Piece = { a18: string; r20: string; a25: string; r25: string; area: number };
const rawPieces: Piece[] = readFileSync(piecesFile, "utf8")
  .trim()
  .split("\n")
  .slice(1)
  .map((l) => {
    const [a18, r20, a25, r25, area] = l.split(",");
    return { a18, r20, a25, r25, area: Number(area) };
  })
  .filter((p) => p.a18 && p.a25 && p.area > 0);

// Överlägget ger också mikroskopiska bitar (under en kvadratmeter, ibland
// mellan områden långt ifrån varandra) från avrundning i geometrin. Bitar under
// 100 m² eller under 0,1 % av både DeSO 2018- och DeSO 2025-ytan tas bort;
// annars kan anpassningen lägga befolkning på dem.
const areaOf = (key: "a18" | "a25") => {
  const m = new Map<string, number>();
  for (const p of rawPieces) m.set(p[key], (m.get(p[key]) ?? 0) + p.area);
  return m;
};
const area18 = areaOf("a18");
const area25 = areaOf("a25");
const pieces = rawPieces.filter(
  (p) => p.area >= 100 && (p.area / area18.get(p.a18)! >= 0.001 || p.area / area25.get(p.a25)! >= 0.001),
);

// Samma totalsumma åt båda hållen (befolkningen växte mellan 2023 och 2024).
const t18 = [...pop18.values()].reduce((a, b) => a + b, 0);
const t25 = [...pop25.values()].reduce((a, b) => a + b, 0);
const rows = new Map([...pop18].map(([k, v]) => [k, (v * t25) / t18]));
const fitted = ipf(
  pieces.map((p) => ({ row: p.a18, col: p.a25, seed: p.area })),
  rows,
  pop25,
);

const pair = new Map<string, number>();
pieces.forEach((p, i) => {
  const key = `${p.r20},${p.r25}`;
  pair.set(key, (pair.get(key) ?? 0) + fitted.weights[i]);
});
// Vilka RegSO har ändrat uppsättning DeSO? DeSO-koden utan sista siffran och
// utan bokstaven identifierar "ursprungsområdet" (delningar och bokstavsbyten
// räknas inte som ändringar).
const parent = (d: string) => d.slice(0, 4) + d.slice(5, 8);
const parents = (file: string) => {
  const m = new Map<string, Set<string>>();
  for (const f of (JSON.parse(readFileSync(file, "utf8")) as { features: { properties: { desokod: string; regsokod: string } }[] }).features) {
    const { desokod, regsokod } = f.properties;
    (m.get(regsokod) ?? m.set(regsokod, new Set()).get(regsokod)!).add(parent(desokod));
  }
  return new Map([...m].map(([k, v]) => [k, [...v].sort().join(" ")]));
};
const p20 = parents(d18File);
const p25 = parents(d25File);
const changed25 = new Set([...p25.keys()].filter((k) => p25.get(k) !== p20.get(k)));
const changed20 = new Set([...p20.keys()].filter((k) => p20.get(k) !== p25.get(k)));
// Givare: RegSO 2020 som skickar minst 1 % av sin befolkning till ett ändrat område.
const overlayFrom = new Map<string, number>();
for (const [k, w] of pair) {
  const a = k.split(",")[0];
  overlayFrom.set(a, (overlayFrom.get(a) ?? 0) + w);
}
for (const [k, w] of pair) {
  const [a, b] = k.split(",");
  if (changed25.has(b) && a !== b && w / overlayFrom.get(a)! >= 0.01) changed20.add(a);
}
for (const a of [...pair.keys()].map((k) => k.split(",")[0])) {
  if (changed20.has(a)) continue;
  // Kod mot kod: hela befolkningen följer med till samma kod.
  for (const k of [...pair.keys()]) if (k.startsWith(`${a},`)) pair.delete(k);
  pair.set(`${a},${a}`, overlayFrom.get(a)!);
}
const crossKommun = [...pair.keys()].filter((k) => k.slice(0, 4) !== k.slice(9, 13));
if (crossKommun.length) console.log(`Par över kommungräns: ${crossKommun.join("; ")}`);
console.log(`Överlägg används för ${changed20.size} RegSO 2020: ${[...changed20].sort().join(", ")}`);

const from = new Map<string, number>();
const to = new Map<string, number>();
for (const [k, w] of pair) {
  const [a, b] = k.split(",");
  from.set(a, (from.get(a) ?? 0) + w);
  to.set(b, (to.get(b) ?? 0) + w);
}
const lines = ["regso2020,regso2025,befolkning,andel_av_regso2020,andel_av_regso2025"];
for (const [k, w] of [...pair].sort(([a], [b]) => a.localeCompare(b))) {
  const [a, b] = k.split(",");
  const fa = from.get(a)! > 0 ? w / from.get(a)! : 0;
  const tb = to.get(b)! > 0 ? w / to.get(b)! : 0;
  // Par under en halv person och 0,1 % åt båda håll är brus.
  if (w < 0.5 || (fa < 0.001 && tb < 0.001)) continue;
  lines.push(`${a},${b},${w.toFixed(1)},${fa.toFixed(4)},${tb.toFixed(4)}`);
}
writeFileSync("data/nycklar/regso2020_regso2025.csv", lines.join("\n") + "\n");

const identical = [...from.keys()].filter((a) => (pair.get(`${a},${a}`) ?? 0) / from.get(a)! >= 0.99).length;
console.log(`IPF: ${fitted.iterations} varv, största avvikelse ${fitted.maxError.toFixed(2)} personer.`);
console.log(`Nyckel klar: ${lines.length - 1} par, ${from.size} RegSO 2020, ${to.size} RegSO 2025.`);
console.log(`${identical} RegSO 2020 har minst 99 % av befolkningen kvar i samma kod.`);
