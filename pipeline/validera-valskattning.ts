/**
 * Testar skattningen av valdeltagande per RegSO på riksdagsvalet 2022, där
 * SCB:s registerbaserade valdeltagande per RegSO (TAB5748) finns som facit.
 *
 * Körning: npm run val:validera   (skriver tabellen till stdout, som markdown)
 *   --rutor   jämför också med startvärden från befolkningsrutor
 */
import { getData, getMetadata, regionCode } from "./lib/pxweb";
import { valdeltagandePerDistrikt } from "./lib/valmyndigheten";
import { skattaValdeltagande, loadVdKey, type Uppsamling, type VdKeyRow } from "./lib/valskattning";
import { buildValdistriktKey, VALKONFIG, type Seed } from "./geo/build-valdistrikt-key";

const withGrid = process.argv.includes("--rutor");

// Facit: TAB5748, RegSO 2020, riksdagsvalet 2022, 18 år och äldre.
const meta = await getMetadata("TAB5748");
const regions = meta.dimensions.Region.codes.filter(regionCode.isRegso2020);
const facitData = await getData("TAB5748", { Region: regions, Bakgrund: ["tot18-"], Kon: ["1+2"], ContentsCode: ["000004WU"], Tid: ["2022"] });
const facit: Map<string, number> = new Map(facitData.rows.filter((r) => r.value !== null && r.value > 0).map((r) => [r.keys.Region, r.value!]));
// Folkmängd per RegSO 2022 för att kunna vikta och dela upp efter storlek.
const popData = await getData("TAB6574", { Region: regions, Alder: ["totalt"], Kon: ["1+2"], ContentsCode: ["000007Y7"], Tid: ["2022"] });
const pop = new Map(popData.rows.map((r) => [r.keys.Region, r.value ?? 0]));

const val = await valdeltagandePerDistrikt("2022", "riksdag");

// Officiellt valdeltagande per kommun (samma värde för alla RegSO i kommunen): det kartan visade tidigare.
const kommun = new Map<string, [number, number]>();
for (const r of val.rows) {
  const k = kommun.get(r.kommun) ?? [0, 0];
  kommun.set(r.kommun, [k[0] + r.roster, k[1] + r.rostberattigade]);
}
const kommunValue = Object.fromEntries([...facit.keys()].map((c) => {
  const k = kommun.get(c.slice(0, 4))!;
  return [c, Math.round((k[0] / k[1]) * 1000) / 10];
}));

function stats(values: Record<string, number | null>) {
  const diffs: { c: string; d: number }[] = [];
  for (const [c, f] of facit) {
    const v = values[c];
    if (typeof v === "number") diffs.push({ c, d: v - f });
  }
  const abs = diffs.map((x) => Math.abs(x.d)).sort((a, b) => a - b);
  const q = (p: number) => abs[Math.min(abs.length - 1, Math.floor(p * abs.length))];
  const mean = diffs.reduce((a, x) => a + x.d, 0) / diffs.length;
  const within = (t: number) => abs.filter((a) => a <= t).length / abs.length;
  // Korrelation mellan skattning och facit
  const xs = diffs.map((x) => (values[x.c] as number));
  const ys = diffs.map((x) => facit.get(x.c)!);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const cov = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0);
  const r = cov / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0));
  return { n: diffs.length, median: q(0.5), p90: q(0.9), p99: q(0.99), max: abs.at(-1)!, bias: mean, within2: within(2), r, diffs };
}

const f1 = (x: number) => x.toFixed(1).replace(".", ",");
const pc = (x: number) => `${Math.round(x * 100)} %`;
const out: string[] = [
  "| Metod | Områden | Median | 90:e percentilen | 99:e percentilen | Största | Medelfel (bias) | Inom ±2 pe | Korrelation |",
  "|---|---|---|---|---|---|---|---|---|",
];
const row = (name: string, s: ReturnType<typeof stats>) =>
  out.push(`| ${name} | ${s.n} | ${f1(s.median)} | ${f1(s.p90)} | ${f1(s.p99)} | ${f1(s.max)} | ${s.bias >= 0 ? "+" : ""}${f1(s.bias)} | ${pc(s.within2)} | ${s.r.toFixed(3).replace(".", ",")} |`);

row("Kommunens värde för alla områden", stats(kommunValue));
const keys: [string, VdKeyRow[]][] = [];
const yta = await buildValdistriktKey("2022", { seed: "yta" });
keys.push(["yta", loadVdKey(VALKONFIG["2022"].keyFile)]);
if (withGrid) {
  const g = await buildValdistriktKey("2022", { seed: "rutor" as Seed, write: false });
  const tmp = `.cache/valdistrikt2022_rutor.csv`;
  (await import("node:fs")).writeFileSync(tmp, g.csv);
  keys.push(["rutor", loadVdKey(tmp)]);
  // Den publicerade nyckeln ska vara den med yta som startvärde om inte rutor visar sig bättre.
  (await import("node:fs")).writeFileSync(VALKONFIG["2022"].keyFile, yta.csv);
}
let best: ReturnType<typeof stats> | undefined;
for (const [seed, key] of keys) {
  for (const u of ["ignorera", "fordela"] as Uppsamling[]) {
    const s = stats(skattaValdeltagande(key, val.rows, { uppsamling: u }).values);
    row(`Valdistrikt, startvärde ${seed}, uppsamlingsdistrikt ${u === "fordela" ? "fördelade" : "utelämnade"}`, s);
    if (seed === "yta" && u === "fordela") best = s;
  }
}
console.log(out.join("\n"));

// Felet efter områdets storlek och de största avvikelserna, för dokumentationen.
if (best) {
  const bySize: [string, (p: number) => boolean][] = [
    ["under 2 000 invånare", (p) => p < 2000],
    ["2 000–5 000", (p) => p >= 2000 && p < 5000],
    ["5 000 eller fler", (p) => p >= 5000],
  ];
  console.log("\n| Områdets folkmängd | Områden | Median | 90:e percentilen |\n|---|---|---|---|");
  for (const [name, f] of bySize) {
    const a = best.diffs.filter((x) => f(pop.get(x.c) ?? 0)).map((x) => Math.abs(x.d)).sort((a, b) => a - b);
    console.log(`| ${name} | ${a.length} | ${f1(a[Math.floor(a.length / 2)])} | ${f1(a[Math.floor(a.length * 0.9)])} |`);
  }
  console.log("\nStörsta avvikelser:");
  for (const x of [...best.diffs].sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 12))
    console.log(`${x.c} facit ${facit.get(x.c)} skattat ${f1(facit.get(x.c)! + x.d)} (${x.d >= 0 ? "+" : ""}${f1(x.d)}), folkmängd ${pop.get(x.c)}`);
}

// Samma metod för region- och kommunvalet (TAB5748 har alla tre valen).
console.log("\n| Val | Områden | Median | 90:e percentilen | Medelfel (bias) | Korrelation |\n|---|---|---|---|---|---|");
for (const [typ, code] of [["riksdag", "000004WU"], ["region", "000004WV"], ["kommun", "000004WW"]] as const) {
  const d = await getData("TAB5748", { Region: regions, Bakgrund: ["tot18-"], Kon: ["1+2"], ContentsCode: [code], Tid: ["2022"] });
  facit.clear();
  for (const r of d.rows) if (r.value !== null && r.value > 0) facit.set(r.keys.Region, r.value);
  const rows = (await valdeltagandePerDistrikt("2022", typ)).rows;
  const s = stats(skattaValdeltagande(keys[0][1], rows).values);
  console.log(`| ${{ riksdag: "Riksdagsvalet", region: "Regionvalet", kommun: "Kommunvalet" }[typ]} | ${s.n} | ${f1(s.median)} | ${f1(s.p90)} | ${s.bias >= 0 ? "+" : ""}${f1(s.bias)} | ${s.r.toFixed(3).replace(".", ",")} |`);
}

