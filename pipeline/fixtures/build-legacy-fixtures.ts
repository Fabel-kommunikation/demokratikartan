/**
 * TESTDATA för fas 1. Läser värdena ur den gamla exporten (Demoraktikartan2)
 * och skriver dem i det nya formatet, så att sajten kan byggas och testas
 * innan pipelinen i fas 2 finns. Allt märks som "testdata" i manifestet och
 * sajten visar en tydlig banderoll. Ersätts helt av pipelinen i fas 2.
 *
 * Undantag:
 * - utanförskapsområdena läses från data/manuella-listor, som redan är en
 *   kontrollerad koppling mot regeringens lista (2026-02-10).
 * - studieförbund och typ av geografi läses direkt från partnerfilerna i
 *   data/partners (originalfilerna från SCB uppdrag, levererade 2026-11-29).
 *
 * Körning: npm run fixtures:build -- <sökväg till Demoraktikartan2>
 */
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import ExcelJS from "exceljs";
import {
  Manifest,
  ManifestDataset,
  PeriodFile,
  type DatasetMeta,
  type SourceInfo,
} from "../../lib/data/schema";

const legacy = process.argv[2];
if (!legacy) {
  console.error("Ange sökväg till den gamla exporten: npm run fixtures:build -- <mapp>");
  process.exit(1);
}

const outDir = resolve("public/data/published");
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const areas: { code: string; name: string; kommunCode: string; kommunName: string }[] = JSON.parse(
  readFileSync("public/data/geo/omraden.json", "utf8"),
).areas;
const regsoCodes = new Set(areas.map((a) => a.code));
const kommunByName = new Map(areas.map((a) => [a.kommunName, a.kommunCode]));
const kommunCodes = new Set(areas.map((a) => a.kommunCode));
const GEO_VERSION = "2020_v2";
const now = new Date().toISOString();

const legacySource = (label: string): SourceInfo => ({
  type: "legacy-export",
  label: `${label} (värden från den gamla appen, ej verifierade)`,
});

const datasets: ManifestDataset[] = [];

function publish(
  meta: DatasetMeta,
  source: SourceInfo,
  periods: Record<string, Record<string, number | string | null>>,
  status: "testdata" | "ok" = "testdata",
  extraWarnings: string[] = [],
  /** Sant för listor som bara pekar ut vissa områden (t.ex. utanförskap). */
  partial = false,
) {
  const expectedCodes = meta.geoLevel === "RegSO" ? regsoCodes : kommunCodes;
  mkdirSync(join(outDir, meta.id), { recursive: true });
  const entries = Object.entries(periods)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([period, raw]) => {
      const warnings: string[] = [...extraWarnings];
      const values: Record<string, number | string | null> = {};
      for (const [code, v] of Object.entries(raw)) {
        if (!expectedCodes.has(code)) {
          warnings.push(`Okänd kod ${code} borttagen`);
          continue;
        }
        if (meta.categories && v !== null && !(String(v) in meta.categories)) {
          warnings.push(`Ogiltig kategori "${v}" för ${code}, visas som saknad`);
          values[code] = null;
          continue;
        }
        values[code] = v;
      }
      // Kategoridataset (t.ex. utanförskap) gäller bara utpekade områden.
      if (!partial) {
        for (const code of expectedCodes) if (!(code in values)) values[code] = null;
      }
      const withValue = Object.values(values).filter((v) => v !== null).length;
      const file = PeriodFile.parse({
        datasetId: meta.id,
        period,
        geoLevel: meta.geoLevel,
        geoVersion: GEO_VERSION,
        values,
      });
      writeFileSync(join(outDir, meta.id, `${period}.json`), JSON.stringify(file));
      return {
        period,
        fetchedAt: now,
        geoVersion: GEO_VERSION,
        coverage: { expected: partial ? withValue : expectedCodes.size, withValue },
        validation: { status, warnings, errors: [] },
      };
    });
  datasets.push(
    ManifestDataset.parse({
      ...meta,
      source,
      periods: entries,
      latestPeriod: entries.at(-1)!.period,
    }),
  );
}

/** Läser första bladet i en Excelfil som rader med cellvärden. */
async function xlsxRows(file: string): Promise<unknown[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const rows: unknown[][] = [];
  wb.worksheets[0].eachRow({ includeEmpty: false }, (row) => {
    rows.push((row.values as unknown[]).slice(1).map((v) => (v && typeof v === "object" && "result" in v ? (v as { result: unknown }).result : v)));
  });
  return rows;
}

const json = (f: string) => JSON.parse(readFileSync(join(legacy, "data/scb_cache", f), "utf8"));
const csvRows = (f: string) =>
  readFileSync(join(legacy, "data", f), "utf8")
    .split(/\r?\n/)
    .map((l) => l.split(","));

// SCB-mått (gamla cachen)
publish(
  {
    id: "arbetsloshet_andel_regso",
    title: "Arbetslösa (andel)",
    definition:
      "Andel arbetslösa av befolkningen. Exakt SCB-tabell och åldersgrupp bekräftas i fas 0.",
    unit: "procent",
    geoLevel: "RegSO",
    cadence: "kvartal",
    group: "Socioekonomi",
  },
  legacySource("SCB"),
  { "2024": json("unemployment_pct_2024.json") },
);
publish(
  {
    id: "utbildning_regso",
    title: "Utbildningsnivå",
    definition:
      "Värdet i den gamla appen kallades \"andel med gymnasiekompetens\". Vilket mått det är bekräftas i fas 0.",
    unit: "procent",
    geoLevel: "RegSO",
    cadence: "ar",
    group: "Socioekonomi",
  },
  legacySource("SCB"),
  { "2024": json("education_gym_pct_2024.json") },
);
publish(
  {
    id: "sei_regso",
    title: "Socioekonomiskt index",
    definition:
      "Måttets definition är oklar i den gamla appen och bekräftas i fas 0. Filerna för 2022 och 2023 var identiska, därför visas bara 2023.",
    unit: "index",
    geoLevel: "RegSO",
    cadence: "ar",
    group: "Socioekonomi",
  },
  legacySource("SCB"),
  { "2023": json("sei_2023.json") },
);
for (const [val, titel] of [
  ["riksdag", "riksdagsvalet"],
  ["region", "regionvalet"],
  ["kommun", "kommunvalet"],
] as const) {
  publish(
    {
      id: `valdeltagande_${val}_regso`,
      title: `Valdeltagande i ${titel}`,
      definition: `Andel röstberättigade som röstade i ${titel}. 2026 års siffror per RegSO är ännu inte publicerade av SCB.`,
      unit: "procent",
      geoLevel: "RegSO",
      cadence: "val",
      group: "Demokrati",
    },
    legacySource("SCB"),
    { "2022": json(`turnout_${val}_2022.json`) },
  );
}

// Studieförbund (partnerfil från SCB uppdrag)
const STUDIE_FIL = "data/partners/studieforbund/scb-uppdrag_deltagare-folkbildning-regso_2014-2023-2024.xlsx";
const studie: Record<string, Record<string, number | null>> = {};
for (const r of await xlsxRows(STUDIE_FIL)) {
  const [year, code, , total] = r;
  if (typeof year !== "number" || typeof code !== "string") continue;
  (studie[String(year)] ??= {})[code] = typeof total === "number" ? total : null;
}
publish(
  {
    id: "studieforbund_deltagare_regso",
    title: "Deltagare i folkbildning",
    definition:
      "Antal deltagare i studieförbundens verksamhet bland folkbokförda i området den 31 december. Samma person kan räknas flera gånger, och både ledare och deltagare ingår. SCB tillför slumpmässig osäkerhet, så låga tal ska tolkas med försiktighet.",
    unit: "antal",
    geoLevel: "RegSO",
    cadence: "ar",
    group: "Folkbildning",
  },
  {
    type: "partner-excel",
    label: "Studieförbundsstatistik, SCB uppdragstjänster",
    partner: "SCB uppdragstjänster",
    file: STUDIE_FIL.split("/").at(-1),
  },
  studie,
);

// Biblioteksbesök per kommun (gamla filen, kommunnamn -> kod)
// Den gamla filen använde ibland ortnamn i stället för kommunnamn. Två går att
// koppla entydigt. "Tornedalen" kan avse flera kommuner och lämnas därför utan
// värde i stället för att gissas.
const ORTNAMN_TILL_KOMMUN: Record<string, string> = { Edsbyn: "Ovanåker", Märsta: "Sigtuna" };
const bibliotek: Record<string, number | null> = {};
const bibliotekVarningar: string[] = [];
for (const line of readFileSync(join(legacy, "data/studieforbund_regso_bibliotek_2024.csv"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([^,]+),"?([\d,]+|-)"?$/);
  if (!m || m[1] === "Kommun") continue;
  const name = ORTNAMN_TILL_KOMMUN[m[1]] ?? m[1];
  const code = kommunByName.get(name);
  if (!code) {
    bibliotekVarningar.push(`Namnet "${m[1]}" matchar ingen kommun och har tagits bort`);
    continue;
  }
  if (name !== m[1]) bibliotekVarningar.push(`"${m[1]}" tolkat som ${name}`);
  // "-" betyder att uppgift saknas i källan: visas som saknad, aldrig som 0.
  bibliotek[code] = m[2] === "-" ? null : Number(m[2].replace(",", "."));
}
for (const [name, code] of kommunByName)
  if (!(code in bibliotek)) bibliotekVarningar.push(`${name} saknas helt i källfilen`);
publish(
  {
    id: "bibliotek_besok_kommun",
    title: "Fysiska biblioteksbesök",
    definition: "Fysiska besök på kommunens folkbibliotek per 100 invånare.",
    unit: "per100inv",
    geoLevel: "kommun",
    cadence: "ar",
    group: "Folkbildning",
  },
  legacySource("Biblioteksstatistik, KB"),
  { "2024": bibliotek },
  "testdata",
  bibliotekVarningar,
);

// Typ av geografi A/B/C (partnerfil från SCB uppdrag)
const KLASS_FIL = "data/partners/geografityp/scb-uppdrag_regso-klassificering.xlsx";
const klass: Record<string, string> = {};
for (const r of await xlsxRows(KLASS_FIL)) {
  if (typeof r[0] === "string" && /^\d{4}R\d{3}$/.test(r[0]) && typeof r[3] === "string") klass[r[0]] = r[3];
}
publish(
  {
    id: "geografityp_regso",
    title: "Typ av geografi",
    definition: "Klassificering av området som landsbygd (A), tätort (B) eller centralort (C), eller en blandning. Definitionen av klasserna bekräftas i fas 0.",
    unit: "kategori",
    geoLevel: "RegSO",
    cadence: "vid-behov",
    group: "Geografi",
    categories: {
      A: "Landsbygd",
      B: "Tätort",
      C: "Centralort",
      AB: "Landsbygd och tätort",
      AC: "Landsbygd och centralort",
      BC: "Tätort och centralort",
      ABC: "Landsbygd, tätort och centralort",
    },
  },
  {
    type: "partner-excel",
    label: "RegSO-klassificering, SCB uppdragstjänster",
    partner: "SCB uppdragstjänster",
    file: KLASS_FIL.split("/").at(-1),
  },
  { okand: klass },
);

// Utanförskapsområden (kontrollerad koppling)
const utanforskap: Record<string, string> = {};
for (const line of readFileSync("data/manuella-listor/utanforskapsomraden_2026-02.csv", "utf8").split(/\r?\n/).slice(1)) {
  const code = line.split(",")[0];
  if (code) utanforskap[code] = "utanforskap";
}
if (Object.keys(utanforskap).length !== 179) throw new Error("Utanförskapslistan ska ha 179 områden");
publish(
  {
    id: "utanforskap_regso",
    title: "Utanförskapsområde",
    definition:
      "Området finns på regeringens lista över 179 områden på utanförskapets karta, framtagen av SCB och Boverket. Listan korrigerades 10 februari 2026.",
    unit: "kategori",
    geoLevel: "RegSO",
    cadence: "vid-behov",
    group: "Geografi",
    categories: { utanforskap: "Utanförskapsområde" },
  },
  {
    type: "manuell-lista",
    label: "Regeringskansliet, Lista: 179 områden på utanförskapets karta",
    url: "https://www.regeringen.se/regeringens-politik/arbete-mot-utanforskap/lista-179-omraden-pa-utanforskapets-karta/",
  },
  { "2026-02": utanforskap },
  "ok",
  [],
  true,
);

const manifest = Manifest.parse({ generatedAt: now, containsTestData: true, datasets });
writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`Skrev ${datasets.length} dataset till ${outDir}`);
for (const d of datasets)
  for (const p of d.periods)
    console.log(`${d.id} ${p.period}: ${p.coverage.withValue}/${p.coverage.expected}`, p.validation.warnings.length ? `(${p.validation.warnings.length} varningar)` : "");
