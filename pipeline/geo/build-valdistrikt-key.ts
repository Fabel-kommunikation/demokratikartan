/**
 * Bygger nyckeln valdistrikt → RegSO som används för att skatta valdeltagandet
 * per RegSO innan SCB publicerar det (se docs/valskattning.md).
 *
 * Metod:
 * 1. Lägg valdistrikten över DeSO (mapshaper -union, SWEREF 99 TM). Varje bit
 *    vet sitt valdistrikt, sin DeSO och sitt RegSO.
 * 2. Fördela de röstberättigade på bitarna med iterativ proportionell
 *    anpassning (IPF), kommun för kommun:
 *    - summan per valdistrikt ska bli antalet röstberättigade i distriktet
 *      (Valmyndigheten, riksdagsvalet),
 *    - summan per DeSO ska bli DeSO-områdets vuxna befolkning (SCB), skalad så
 *      att kommunens summa blir densamma som antalet röstberättigade,
 *    - startvärde är bitens yta, eller (med --rutor) befolkningen i SCB:s
 *      kilometerrutor som bitens yta täcker.
 *    Det gör att ett valdistrikt som delas av en DeSO-gräns får sina väljare
 *    där människorna bor, inte där ytan är störst.
 * 3. Summera per par (valdistrikt, RegSO).
 *
 * Körning: npm run geo:valkey -- 2026   (eller 2022, som används för att testa metoden)
 * Utdata:  data/nycklar/valdistrikt2026_regso2025.csv, data/nycklar/valdistrikt2022_regso2020.csv
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { wfsLayer, CACHE_DIR } from "../lib/wfs";
import { getData, getMetadata, regionCode } from "../lib/pxweb";
import { ipf } from "../lib/ipf";
import { valdeltagandePerDistrikt, valdistriktGeometry, type ValAr } from "../lib/valmyndigheten";

/** Vilken indelning och vilket befolkningsår som hör till varje val. */
export const VALKONFIG: Record<ValAr, { deso: string; regso: string; popYear: string; keyFile: string; grid: string }> = {
  "2022": { deso: "DeSO_2018", regso: "RegSO 2020", popYear: "2022", keyFile: "data/nycklar/valdistrikt2022_regso2020.csv", grid: "befolkning_1km_2022" },
  "2026": { deso: "DeSO_2025", regso: "RegSO 2025", popYear: "2025", keyFile: "data/nycklar/valdistrikt2026_regso2025.csv", grid: "befolkning_1km_2025" },
};

export type Seed = "yta" | "rutor";

/** Vuxen befolkning per DeSO: 20 år och äldre plus 40 % av 15–19 år (≈ 18–19 år). */
async function adultsPerDeso(desoLayer: string, year: string): Promise<Map<string, number>> {
  const meta = await getMetadata("TAB6574");
  const is2025 = desoLayer === "DeSO_2025";
  const regions = meta.dimensions.Region.codes.filter((c) => (is2025 ? regionCode.isDeso2025(c) : /^\d{4}[ABC]\d{4}$/.test(c)));
  const young = ["-4", "5-9", "10-14", "15-19"];
  const d = await getData("TAB6574", { Region: regions, Alder: ["totalt", ...young], Kon: ["1+2"], ContentsCode: ["000007Y7"], Tid: [year] });
  const m = new Map<string, number>();
  for (const r of d.rows) {
    if (r.value === null) continue;
    const c = regionCode.strip(r.keys.Region);
    const sign = r.keys.Alder === "totalt" ? 1 : r.keys.Alder === "15-19" ? -0.6 : -1;
    m.set(c, (m.get(c) ?? 0) + sign * r.value);
  }
  for (const [c, v] of m) m.set(c, Math.max(0, v));
  return m;
}

/** Befolkningsfältet i SCB:s kilometerrutor. */
const GRID_POP_FIELD = "beftotalt";

/** Gör om ett lager från SCB:s WFS (WGS 84) till SWEREF 99 TM, med cache. */
async function sweref(file: string): Promise<string> {
  const out = file.replace(/\.geojson$/, ".sweref.geojson");
  if (!existsSync(out))
    execFileSync(resolve("node_modules/.bin/mapshaper"), ["-i", file, "-proj", "EPSG:3006", "-o", out, "format=geojson"], {
      stdio: ["ignore", "ignore", "inherit"],
    });
  return out;
}

type Piece = { vd: string; deso: string; regso: string; area: number; seed: number };

/** Bitar valdistrikt × DeSO, med startvärde efter yta eller befolkningsrutor. */
async function pieces(year: ValAr, seed: Seed): Promise<Piece[]> {
  const cfg = VALKONFIG[year];
  const vdFile = await valdistriktGeometry(year);
  const desoFile = await wfsLayer(cfg.deso);
  const out = join(CACHE_DIR, `valdistrikt${year}_x_${cfg.deso}_${seed}.csv`);
  const grid = seed === "rutor" ? await sweref(await wfsLayer(cfg.grid)) : undefined;
  const names = grid ? "vd,deso,grid" : "vd,deso";
  // Alla lager i SWEREF 99 TM (valdistrikten är det redan) innan de läggs ihop.
  execFileSync(
    resolve("node_modules/.bin/mapshaper"),
    [
      "-i", vdFile, await sweref(desoFile), ...(grid ? [grid] : []), "combine-files",
      "-rename-layers", names,
      "-each", "d=desokod, r=regsokod", "target=deso",
      "-filter-fields", "d,r", "target=deso",
      ...(grid ? ["-each", `gp=Number(${GRID_POP_FIELD}) || 0`, "target=grid", "-filter-fields", "gp", "target=grid"] : []),
      "-union", `target=${names}`, `fields=vd,d,r${grid ? ",gp" : ""}`, "name=u",
      "-each", "area=this.area",
      "-o", out, "format=csv",
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
  const lines = readFileSync(out, "utf8").trim().split("\n");
  const header = lines[0].split(",");
  const ix = (n: string) => header.indexOf(n);
  const raw = lines.slice(1).map((l) => {
    const c = l.split(",");
    return { vd: c[ix("vd")], deso: c[ix("d")], regso: c[ix("r")], area: Number(c[ix("area")]), gp: seed === "rutor" ? Number(c[ix("gp")]) || 0 : 0 };
  });
  const ok = raw.filter((p) => p.vd && p.deso && p.area > 0);
  // Startvärde för rutor: rutans befolkning × bitens andel av rutans yta. Rutor
  // på 1 km² = 1e6 m². Obebodda rutor finns inte i lagret och får ett litet
  // golv så att anpassningen kan använda dem om inget annat finns.
  return ok.map((p) => ({ ...p, seed: seed === "rutor" ? (p.gp * p.area) / 1e6 + p.area * 1e-6 : p.area }));
}

export async function buildValdistriktKey(year: ValAr, { seed = "yta" as Seed, write = true } = {}) {
  const cfg = VALKONFIG[year];
  const [all, adults, val] = await Promise.all([pieces(year, seed), adultsPerDeso(cfg.deso, cfg.popYear), valdeltagandePerDistrikt(year, "riksdag")]);

  // Samma brusfilter som i nyckeln RegSO 2020 → 2025.
  const areaBy = (k: "vd" | "deso") => {
    const m = new Map<string, number>();
    for (const p of all) m.set(p[k], (m.get(p[k]) ?? 0) + p.area);
    return m;
  };
  const aVd = areaBy("vd");
  const aDeso = areaBy("deso");
  const ps = all.filter(
    (p) =>
      p.vd.slice(0, 4) === p.deso.slice(0, 4) &&
      p.area >= 100 &&
      (p.area / aVd.get(p.vd)! >= 0.001 || p.area / aDeso.get(p.deso)! >= 0.001),
  );

  const electorate = new Map(val.rows.filter((r) => r.rostberattigade > 0).map((r) => [r.vd, r.rostberattigade]));
  const vdInPieces = new Set(ps.map((p) => p.vd));
  const vdUtanGeometri = [...electorate.keys()].filter((v) => !vdInPieces.has(v));

  // IPF kommun för kommun, så att DeSO-befolkningen kan skalas till kommunens röstberättigade.
  const weights: number[] = new Array(ps.length).fill(0);
  const byKommun = new Map<string, number[]>();
  ps.forEach((p, i) => (byKommun.get(p.vd.slice(0, 4)) ?? byKommun.set(p.vd.slice(0, 4), []).get(p.vd.slice(0, 4))!).push(i));
  let maxError = 0;
  for (const [, idx] of byKommun) {
    const vds = new Set(idx.map((i) => ps[i].vd));
    const desos = new Set(idx.map((i) => ps[i].deso));
    const cols = new Map([...vds].map((v) => [v, electorate.get(v) ?? 0]));
    const totE = [...cols.values()].reduce((a, b) => a + b, 0);
    const totA = [...desos].reduce((a, d) => a + (adults.get(d) ?? 0), 0);
    const rows = new Map([...desos].map((d) => [d, totA > 0 ? ((adults.get(d) ?? 0) * totE) / totA : 0]));
    const r = ipf(idx.map((i) => ({ row: ps[i].deso, col: ps[i].vd, seed: ps[i].seed })), rows, cols, { maxIterations: 1000, tolerance: 0.5 });
    idx.forEach((i, j) => (weights[i] = r.weights[j]));
    maxError = Math.max(maxError, r.maxError);
  }

  const pair = new Map<string, number>();
  ps.forEach((p, i) => {
    const k = `${p.vd},${p.regso}`;
    pair.set(k, (pair.get(k) ?? 0) + weights[i]);
  });
  const fromVd = new Map<string, number>();
  const toRegso = new Map<string, number>();
  for (const [k, w] of pair) {
    const [v, r] = k.split(",");
    fromVd.set(v, (fromVd.get(v) ?? 0) + w);
    toRegso.set(r, (toRegso.get(r) ?? 0) + w);
  }
  const lines = ["valdistrikt,regso,rostberattigade,andel_av_valdistrikt,andel_av_regso"];
  for (const [k, w] of [...pair].sort(([a], [b]) => a.localeCompare(b))) {
    const [v, r] = k.split(",");
    if (w < 0.5) continue; // under en halv person är brus
    lines.push(`${v},${r},${w.toFixed(1)},${(w / fromVd.get(v)!).toFixed(4)},${(w / toRegso.get(r)!).toFixed(4)}`);
  }
  if (write) writeFileSync(cfg.keyFile, lines.join("\n") + "\n");
  const stats = {
    par: lines.length - 1,
    valdistrikt: fromVd.size,
    regso: toRegso.size,
    vdUtanGeometri,
    ipfStorstaAvvikelse: maxError,
  };
  console.log(
    `Nyckel ${year} (${seed}): ${stats.par} par, ${stats.valdistrikt} valdistrikt, ${stats.regso} RegSO. ` +
      `Valdistrikt utan geometri: ${vdUtanGeometri.length ? vdUtanGeometri.join(", ") : "inga"}. IPF största avvikelse ${maxError.toFixed(1)}.`,
  );
  return { file: cfg.keyFile, csv: lines.join("\n") + "\n", stats };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const year = (process.argv[2] ?? "2026") as ValAr;
  const seed = (process.argv.includes("--rutor") ? "rutor" : "yta") as Seed;
  await buildValdistriktKey(year, { seed });
}
