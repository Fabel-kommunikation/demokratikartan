/**
 * Partnerfiler i data/partners/ och manuella listor i data/manuella-listor/.
 * Filerna läses som de är; alla avvikelser hamnar som varningar i rapporten.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { sha256 } from "../lib/http";
import { translateCategories, type KeyRow } from "../lib/regso-key";
import type { DatasetInput } from "../lib/publish";

/** Läser ett blad som rader med cellvärden (formler ersätts med sitt resultat). */
export async function xlsxRows(file: string, sheet = 0): Promise<unknown[][]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const rows: unknown[][] = [];
  wb.worksheets[sheet].eachRow({ includeEmpty: false }, (row) => {
    rows.push((row.values as unknown[]).slice(1).map((v) => (v && typeof v === "object" && "result" in v ? (v as { result: unknown }).result : v)));
  });
  return rows;
}

const fileHash = (f: string) => sha256(readFileSync(f));
/** Senaste filen i en mapp (filnamnen innehåller år eller datum). */
const latestFile = (dir: string, ext = ".xlsx") => {
  const files = readdirSync(dir).filter((f) => f.endsWith(ext)).sort();
  if (!files.length) throw new Error(`Ingen ${ext}-fil i ${dir}`);
  return join(dir, files.at(-1)!);
};

type Area = { code: string; name: string };

/**
 * Kontrollerar att områdesnamnen i en partnerfil stämmer med RegSO 2025.
 * SCB uppdragstjänster levererar på RegSO 2025; namnen avslöjar om en fil
 * skulle vara på RegSO 2020 (t.ex. 1275R002 heter "Perstorp sydöstra tätorten"
 * i 2025 men "Perstorp nordöstra tätorten" i 2020).
 */
function checkNames(names: Map<string, string>, areas: Map<string, Area>): string[] {
  const norm = (s: string) => s.replace(/^.*\((.*)\)$/, "$1").trim().toLowerCase();
  const wrong = [...names].filter(([c, n]) => areas.has(c) && norm(n) !== areas.get(c)!.name.toLowerCase());
  return wrong.length
    ? [`${wrong.length} områdesnamn skiljer sig från RegSO 2025 (koden gäller): ${wrong.slice(0, 8).map(([c, n]) => `${c} "${n}" (SCB: "${areas.get(c)!.name}")`).join(", ")}`]
    : [];
}

export async function studieforbund(areas: Map<string, Area>, pop: Map<string, Record<string, number | null>>): Promise<DatasetInput[]> {
  const file = latestFile("data/partners/studieforbund");
  const hash = fileHash(file);
  const byYear: Record<string, Record<string, number | null>> = {};
  const names = new Map<string, string>();
  for (const [year, code, name, total] of await xlsxRows(file)) {
    if (typeof year !== "number" || typeof code !== "string") continue;
    if (code === "9999R999") continue; // "Restförda": inte ett område
    (byYear[String(year)] ??= {})[code] = typeof total === "number" ? total : null;
    if (typeof name === "string") names.set(code, name);
  }
  const nameWarnings = checkNames(names, areas);
  const latest = Object.keys(byYear).sort().at(-1);
  const source = {
    type: "partner-excel" as const,
    label: "Studieförbundsstatistik, SCB uppdragstjänster",
    partner: "SCB uppdragstjänster",
    file: file.split("/").at(-1),
  };
  const group = "Folkbildning";
  const note =
    "Samma person kan räknas flera gånger, och både ledare och deltagare ingår. SCB tillför slumpmässig osäkerhet, så låga tal ska tolkas med försiktighet.";
  const antal: DatasetInput = {
    meta: {
      id: "studieforbund_deltagare_regso",
      title: "Deltagare i studieförbund",
      definition: `Antal deltagare i studieförbundens verksamhet bland folkbokförda i området den 31 december. ${note}`,
      unit: "antal",
      geoLevel: "RegSO",
      cadence: "ar",
      group,
    },
    source,
    periods: Object.entries(byYear).map(([period, values]) => ({ period, values, rawSha256: hash, warnings: period === latest ? nameWarnings : [] })),
  };
  const per100: DatasetInput = {
    meta: {
      id: "studieforbund_per100_regso",
      title: "Deltagare i studieförbund per 100 invånare",
      definition: `Antal deltagare i studieförbundens verksamhet per 100 folkbokförda i området samma år. ${note}`,
      unit: "per100inv",
      geoLevel: "RegSO",
      cadence: "ar",
      group,
    },
    source,
    periods: Object.entries(byYear).map(([period, values]) => {
      const p = pop.get(period);
      const warnings = period === latest ? [...nameWarnings] : [];
      if (!p) warnings.push(`Folkmängd saknas för ${period}`);
      return {
        period,
        rawSha256: hash,
        warnings,
        values: Object.fromEntries(
          Object.entries(values).map(([c, v]) => {
            const n = p?.[c];
            // Områden med färre än 50 invånare ger orimliga kvoter.
            return [c, v == null || n == null || n < 50 ? null : Math.round((v / n) * 1000) / 10];
          }),
        ),
      };
    }),
  };
  return [antal, per100];
}

export async function geografityp(areas: Map<string, Area>, pop2024: Record<string, number | null> | undefined): Promise<DatasetInput> {
  const file = latestFile("data/partners/geografityp");
  const values: Record<string, string> = {};
  const names = new Map<string, string>();
  let popMatches = 0;
  for (const [code, name, inv, typ] of await xlsxRows(file)) {
    if (typeof code !== "string" || !/^\d{4}R\d{3}$/.test(code) || typeof typ !== "string") continue;
    values[code] = typ.trim();
    if (typeof name === "string") names.set(code, name);
    if (pop2024 && typeof inv === "number" && pop2024[code] === inv) popMatches++;
  }
  const warnings = checkNames(names, areas);
  // Filen saknar årtal. Invånarkolumnen visar vilket år klassningen bygger på.
  const matchesAll = popMatches > Object.keys(values).length * 0.95;
  if (!matchesAll) warnings.push(`Invånarkolumnen stämmer bara för ${popMatches} områden med folkmängden 2024; årtalet är osäkert`);
  return {
    meta: {
      id: "geografityp_regso",
      title: "Typ av geografi",
      definition:
        "Klassificering av området som landsbygd (A), tätort (B) eller centralort (C), eller en blandning av dem. Framtagen av SCB på uppdrag, med befolkningen 2024 som underlag.",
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
    source: {
      type: "partner-excel",
      label: "RegSO-klassificering, SCB uppdragstjänster",
      partner: "SCB uppdragstjänster",
      file: file.split("/").at(-1),
    },
    periods: [{ period: matchesAll ? "2024" : "okand", values, rawSha256: fileHash(file), warnings }],
  };
}

export async function bibliotek(pop: Map<string, number | null>, year: string): Promise<DatasetInput> {
  const file = latestFile("data/partners/bibliotek");
  const rows = await xlsxRows(file);
  const header = rows[0] as string[];
  const col = (n: string) => {
    const i = header.indexOf(n);
    if (i < 0) throw new Error(`Kolumnen ${n} saknas i ${file}`);
    return i;
  };
  const [iTyp, iKom, iBesok, iNamn] = [col("Bibliotekstyp"), col("Kommunkod"), col("Besok01"), col("Bibliotek")];
  // Kommunens folkbibliotek finns under två typer: folkbib och folkskolbib
  // (kombinerade folk- och skolbibliotek). Båda behövs för alla 290 kommuner.
  const byKommun = new Map<string, { sum: number; missing: string[] }>();
  for (const r of rows.slice(1)) {
    if (r[iTyp] !== "folkbib" && r[iTyp] !== "folkskolbib") continue;
    const k = String(r[iKom]).padStart(4, "0");
    const e = byKommun.get(k) ?? byKommun.set(k, { sum: 0, missing: [] }).get(k)!;
    if (typeof r[iBesok] === "number") e.sum += r[iBesok] as number;
    else e.missing.push(String(r[iNamn]));
  }
  const warnings: string[] = [];
  const values: Record<string, number | null> = {};
  for (const [k, e] of byKommun) {
    const n = pop.get(k);
    if (e.missing.length) {
      // Ofullständig summa visas inte: hellre saknat än för lågt.
      warnings.push(`${k}: uppgift om fysiska besök saknas för ${e.missing.join(", ")}`);
      values[k] = null;
    } else if (e.sum === 0) {
      // Ett folkbibliotek utan ett enda besök är inte rimligt: troligen inte inrapporterat.
      warnings.push(`${k}: 0 fysiska besök rapporterade, visas som saknat`);
      values[k] = null;
    } else values[k] = n ? Math.round((e.sum / n) * 1000) / 10 : null;
  }
  return {
    meta: {
      id: "bibliotek_besok_kommun",
      title: "Fysiska biblioteksbesök",
      definition:
        "Fysiska besök på kommunens folkbibliotek (inklusive kombinerade folk- och skolbibliotek och bokbuss) per 100 invånare under året. Kommuner där något bibliotek saknar uppgift visas som saknade.",
      unit: "per100inv",
      geoLevel: "kommun",
      cadence: "ar",
      group: "Folkbildning",
    },
    source: { type: "partner-excel", label: "Biblioteksstatistik, Kungliga biblioteket", partner: "Kungliga biblioteket", file: file.split("/").at(-1) },
    periods: [{ period: year, values, rawSha256: fileHash(file), warnings }],
  };
}

/** Regeringens 179 utanförskapsområden, angivna på RegSO 2020, översatta till RegSO 2025. */
export function utanforskap(key: KeyRow[], areas: Map<string, Area>): DatasetInput {
  const file = "data/manuella-listor/utanforskapsomraden_2026-02.csv";
  const lines = readFileSync(file, "utf8").trim().split(/\r?\n/).slice(1);
  const listed = new Map(lines.map((l) => [l.split(",")[0], l.split(",")[1]]));
  const errors: string[] = [];
  if (listed.size !== 179) errors.push(`Listan har ${listed.size} områden, väntade 179`);
  const src: Record<string, string | null> = {};
  for (const c of listed.keys()) src[c] = "utanforskap";
  const { values, mixed } = translateCategories(key, src);
  const warnings: string[] = [];
  // Områden på listan som delats eller flyttats i RegSO 2025.
  for (const c of listed.keys()) {
    const rows = key.filter((k) => k.from === c);
    const same = rows.find((k) => k.to === c)?.shareOfFrom ?? 0;
    if (same < 0.99) warnings.push(`${c} ${listed.get(c)}: ${Math.round(same * 100)} % av befolkningen finns kvar i samma kod i RegSO 2025`);
  }
  for (const m of mixed.filter((m) => values[m.code] === "utanforskap" && m.winnerShare < 0.95))
    warnings.push(`${m.code}: ${Math.round(m.winnerShare * 100)} % av befolkningen kommer från ett utanförskapsområde`);
  const marked = Object.entries(values).filter(([, v]) => v === "utanforskap").map(([c]) => c);
  if (marked.length !== listed.size) warnings.push(`${marked.length} områden markerade i RegSO 2025 mot ${listed.size} i listan`);
  const renamed = marked.filter((c) => listed.has(c) && areas.get(c) && areas.get(c)!.name !== listed.get(c));
  if (renamed.length) warnings.push(`Namnbyte i RegSO 2025: ${renamed.map((c) => `${c} ${listed.get(c)} → ${areas.get(c)!.name}`).join(", ")}`);
  return {
    meta: {
      id: "utanforskap_regso",
      title: "Utanförskapsområde",
      definition:
        "Området finns på regeringens lista över 179 områden på utanförskapets karta, framtagen av SCB och Boverket. Listan korrigerades 10 februari 2026 och anger områden i RegSO 2020; här översatta till RegSO 2025.",
      unit: "kategori",
      geoLevel: "RegSO",
      cadence: "vid-behov",
      group: "Geografi",
      categories: { utanforskap: "Utanförskapsområde" },
    },
    source: {
      type: "manuell-lista",
      label: "Regeringskansliet, Lista: 179 områden på utanförskapets karta",
      url: "https://www.regeringen.se/regeringens-politik/arbete-mot-utanforskap/lista-179-omraden-pa-utanforskapets-karta/",
      file: file.split("/").at(-1),
    },
    partial: true,
    periods: [
      {
        period: "2026-02",
        values: Object.fromEntries(marked.map((c) => [c, "utanforskap"])),
        rawSha256: fileHash(file),
        sourceGeoVersion: "RegSO 2020",
        warnings,
        errors,
      },
    ],
  };
}
