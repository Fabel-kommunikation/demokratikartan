/**
 * Bygger förenklad RegSO-geometri för sajten.
 *
 * Indata: RegSO 2025 från SCB:s geodata (WFS, lager stat:RegSO_2025). Kommunnamn
 * hämtas från SCB:s statistikdatabas (regionlistan i TAB6574), eftersom
 * geodatan bara har kommunkod. En egen GeoJSON-fil kan anges som argument.
 * Utdata (public/data/geo/):
 *   - regso.topo.json  förenklad geometri för hela landet (cirka 1,4 MB, mot 57 MB i originalet)
 *   - omraden.json     lista över alla områden utan geometri (filter, sök, tabell)
 *
 * Körning: npm run geo:build   (eller npm run geo:build -- <fil.geojson>)
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { wfsLayer } from "../lib/wfs";
import { getMetadata, regionCode } from "../lib/pxweb";

const source = process.argv[2] ?? (await wfsLayer("RegSO_2025"));
if (!existsSync(source)) {
  console.error(`Filen finns inte: ${source}`);
  process.exit(1);
}

// Kommunnamn: SCB:s etiketter har formen "0114 Upplands Väsby".
const regionLabels = (await getMetadata("TAB6574")).dimensions.Region.labels;
const kommunNamn = new Map(
  Object.entries(regionLabels)
    .filter(([c]) => regionCode.isKommun(c))
    .map(([c, l]) => [c, l.replace(/^\d{4}\s+/, "")]),
);

const outDir = resolve("public/data/geo");
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

type Props = {
  regsokod: string;
  regsonamn: string;
  kommunkod: string;
  kommunnamn?: string;
  lanskod: string;
  version: string;
};

const geo = JSON.parse(readFileSync(source, "utf8")) as {
  features: { properties: Props }[];
};

// 1. Områdeslista utan geometri
const areas = geo.features
  .map((f) => ({
    code: f.properties.regsokod,
    name: f.properties.regsonamn,
    kommunCode: f.properties.kommunkod,
    kommunName: f.properties.kommunnamn ?? kommunNamn.get(f.properties.kommunkod) ?? "",
    lanCode: f.properties.lanskod,
  }))
  .sort((a, b) => a.code.localeCompare(b.code));
const versions = [...new Set(geo.features.map((f) => f.properties.version))];
if (versions.length !== 1) throw new Error(`Blandade RegSO-versioner: ${versions.join(", ")}`);
const codes = new Set(areas.map((a) => a.code));
if (codes.size !== areas.length) throw new Error("Dubblerade RegSO-koder i geometrin");
const utanNamn = areas.filter((a) => !a.kommunName).map((a) => a.kommunCode);
if (utanNamn.length) throw new Error(`Kommunnamn saknas för ${[...new Set(utanNamn)].join(", ")}`);
const kommunCount = new Set(areas.map((a) => a.kommunCode)).size;
if (kommunCount !== 290) throw new Error(`Väntade 290 kommuner, fick ${kommunCount}`);
writeFileSync(
  join(outDir, "omraden.json"),
  JSON.stringify({ geoLevel: "RegSO", geoVersion: versions[0], count: areas.length, areas }),
);

// 2. Förenkling med mapshaper. Bara de fält sajten behöver följer med.
const mapshaper = resolve("node_modules/.bin/mapshaper");
execFileSync(
  mapshaper,
  [
    "-i", source, "name=regso",
    "-filter-fields", "regsokod,kommunkod,lanskod",
    "-rename-fields", "code=regsokod,k=kommunkod,l=lanskod",
    "-simplify", "weighted", "keep-shapes", "8%",
    "-clean",
    "-o", join(outDir, "regso.topo.json"), "format=topojson", "quantization=1e5",
  ],
  { stdio: "inherit" },
);

console.log(`Klart: ${areas.length} områden, version ${versions[0]}`);
