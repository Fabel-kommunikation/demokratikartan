/**
 * Bygger förenklad RegSO-geometri för sajten.
 *
 * Indata: RegSO-polygoner som GeoJSON (i dag regso.json från den gamla exporten,
 * version 2020_v2; i fas 2 hämtas filen från SCB:s geodata).
 * Utdata (public/data/geo/):
 *   - regso.topo.json  förenklad geometri för hela landet (cirka 1,4 MB, mot 57 MB i originalet)
 *   - omraden.json     lista över alla områden utan geometri (filter, sök, tabell)
 *
 * Körning: npm run geo:build -- <sökväg till regso.json>
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

const source = process.argv[2] ?? process.env.REGSO_GEOJSON;
if (!source || !existsSync(source)) {
  console.error("Ange sökväg till RegSO-GeoJSON: npm run geo:build -- <fil>");
  process.exit(1);
}

const outDir = resolve("public/data/geo");
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

type Props = {
  regsokod: string;
  regsonamn: string;
  kommunkod: string;
  kommunnamn: string;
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
    kommunName: f.properties.kommunnamn,
    lanCode: f.properties.lanskod,
  }))
  .sort((a, b) => a.code.localeCompare(b.code));
const versions = [...new Set(geo.features.map((f) => f.properties.version))];
if (versions.length !== 1) throw new Error(`Blandade RegSO-versioner: ${versions.join(", ")}`);
const codes = new Set(areas.map((a) => a.code));
if (codes.size !== areas.length) throw new Error("Dubblerade RegSO-koder i geometrin");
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
