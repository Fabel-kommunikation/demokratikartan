/**
 * Hämtar, kontrollerar och publicerar all data till public/data/published.
 *
 * Körning: npm run data:update
 *   --rapport <fil>   skriv kontrollrapporten (markdown) till filen
 *
 * Varje dataset hämtas för sig. Om ett dataset misslyckas ligger den senast
 * publicerade versionen kvar och felet syns i rapporten.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Publisher, type DatasetInput } from "./lib/publish";
import { loadKey } from "./lib/regso-key";
import * as scb from "./datasets/scb";
import * as partners from "./datasets/partners";
import * as val from "./datasets/valmyndigheten";

const args = process.argv.slice(2);
const reportFile = args.includes("--rapport") ? args[args.indexOf("--rapport") + 1] : undefined;

const areaIndex: { geoVersion: string; areas: { code: string; name: string; kommunCode: string }[] } = JSON.parse(
  readFileSync("public/data/geo/omraden.json", "utf8"),
);
const areas = new Map(areaIndex.areas.map((a) => [a.code, a]));
const geo = {
  RegSO: new Set(areas.keys()),
  kommun: new Set(areaIndex.areas.map((a) => a.kommunCode)),
  geoVersion: areaIndex.geoVersion,
};
const key = loadKey();
const pub = new Publisher(resolve("public/data/published"), geo);

/** Ordningen i menyn. */
const ORDER = [
  "valdeltagande_riksdag_regso_skattning",
  "valdeltagande_region_regso_skattning",
  "valdeltagande_kommun_regso_skattning",
  "valdeltagande_riksdag_regso",
  "valdeltagande_region_regso",
  "valdeltagande_kommun_regso",
  "valdeltagande_riksdag_kommun",
  "valdeltagande_region_kommun",
  "valdeltagande_kommun_kommun",
  "lag_ekonomisk_standard_regso",
  "arbetsloshet_regso",
  "arbetsloshet_kommun_manad",
  "utbildning_forgymnasial_regso",
  "utbildning_eftergymnasial_regso",
  "sei_regso",
  "studieforbund_per100_regso",
  "studieforbund_deltagare_regso",
  "bibliotek_besok_kommun",
  "folkmangd_regso",
  "geografityp_regso",
  "utanforskap_regso",
];

async function step(ids: string[], f: () => Promise<DatasetInput | DatasetInput[]>) {
  const t0 = Date.now();
  try {
    const out = await f();
    for (const d of Array.isArray(out) ? out : [out]) pub.add(d);
    console.log(`✓ ${ids.join(", ")} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`✗ ${ids.join(", ")}: ${msg}`);
    for (const id of ids) pub.failed(id, msg);
  }
}

// Folkmängd först: den behövs som nämnare.
let popByYear = new Map<string, Record<string, number | null>>();
await step(["folkmangd_regso"], async () => {
  const r = await scb.folkmangd(key);
  popByYear = r.byYear;
  return r.dataset;
});
await step(["valdeltagande_riksdag_regso", "valdeltagande_region_regso", "valdeltagande_kommun_regso"], () => scb.valdeltagandeRegso(key));
await step(
  ["valdeltagande_riksdag_regso_skattning", "valdeltagande_region_regso_skattning", "valdeltagande_kommun_regso_skattning"],
  () => val.valdeltagandeSkattning(key),
);
await step(["valdeltagande_riksdag_kommun", "valdeltagande_region_kommun", "valdeltagande_kommun_kommun"], () => scb.valdeltagandeKommun());
await step(["lag_ekonomisk_standard_regso"], () => scb.lagEkonomiskStandard(key));
await step(["arbetsloshet_regso"], () => scb.arbetsloshet(key));
await step(["arbetsloshet_kommun_manad"], () => scb.arbetsloshetKommunManad());
await step(["utbildning_forgymnasial_regso", "utbildning_eftergymnasial_regso"], () => scb.utbildning());
await step(["sei_regso"], () => scb.sei(key));
await step(["studieforbund_deltagare_regso", "studieforbund_per100_regso"], () => partners.studieforbund(areas, popByYear));
await step(["geografityp_regso"], () => partners.geografityp(areas, popByYear.get("2024")));
await step(["bibliotek_besok_kommun"], async () => {
  // Filnamnet anger verksamhetsåret, t.ex. kb_biblioteksstatistik_2025.xlsx.
  const year = (await import("node:fs")).readdirSync("data/partners/bibliotek").filter((f) => f.endsWith(".xlsx")).sort().at(-1)!.match(/(\d{4})/)![1];
  return partners.bibliotek(await scb.folkmangdKommun(year), year);
});
await step(["utanforskap_regso"], async () => partners.utanforskap(key, areas));

const { report, changed, hasErrors } = pub.finish(ORDER);
if (reportFile) writeFileSync(reportFile, report);
console.log(changed ? "Datan har ändrats." : "Ingen ändring i datan.");
if (hasErrors) console.log("Det finns fel, se rapporten.");
