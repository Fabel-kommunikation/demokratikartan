/**
 * Dataset från SCB:s statistikdatabas (PxWebApi 2.0).
 */
import { getData, getMetadata, regionCode } from "../lib/pxweb";
import { translateCounts, translateRates, type KeyRow } from "../lib/regso-key";
import type { DatasetInput, PeriodInput } from "../lib/publish";
import { column, derive, fetchRegsoTable, pct, type RegsoTable, type YearData } from "./scb-regso";

const tableUrl = (id: string) => `https://www.statistikdatabasen.scb.se/pxweb/sv/ssd/-/${id}`;
const scbSource = (id: string, label: string) => ({ type: "scb-api" as const, label: `SCB, ${label} (${id})`, url: tableUrl(id), table: id });

/** Gör om ett år till en period, och räknar om från RegSO 2020 vid behov. */
function toPeriod(
  t: RegsoTable,
  y: YearData,
  values: Record<string, number | null>,
  key: KeyRow[],
  kind: "count" | "rate",
  decimals = 1,
): PeriodInput {
  const translated = y.version === "2020";
  return {
    period: y.year,
    values: translated ? (kind === "count" ? translateCounts(key, values) : translateRates(key, values, decimals)) : values,
    sourceUpdatedAt: t.updated,
    rawSha256: t.sha256,
    ...(translated ? { sourceGeoVersion: "RegSO 2020" } : {}),
  };
}

/** Folkmängd per RegSO, alla år. Returneras också för att användas som nämnare. */
export async function folkmangd(key: KeyRow[]) {
  const t = await fetchRegsoTable("TAB6574", { Alder: ["totalt"], Kon: ["1+2"], ContentsCode: ["000007Y7"] }, () => "n");
  const periods = t.years.map((y) => toPeriod(t, y, column(y, "n"), key, "count"));
  // Antal personer avrundas till heltal efter omräkning.
  for (const p of periods)
    for (const [c, v] of Object.entries(p.values)) if (typeof v === "number") p.values[c] = Math.round(v);
  const dataset: DatasetInput = {
    meta: {
      id: "folkmangd_regso",
      title: "Folkmängd",
      definition: "Antal folkbokförda personer i området den 31 december. Från 2025 har SCB tillfört en liten slumpmässig osäkerhet för att skydda enskilda.",
      unit: "antal",
      geoLevel: "RegSO",
      cadence: "ar",
      group: "Befolkning",
    },
    source: scbSource("TAB6574", "Folkmängden per region efter ålder och kön"),
    periods,
  };
  const byYear = new Map(periods.map((p) => [p.period, p.values as Record<string, number | null>]));
  return { dataset, byYear };
}

export async function arbetsloshet(key: KeyRow[]): Promise<DatasetInput> {
  const t = await fetchRegsoTable(
    "TAB6680",
    { Kon: ["1+2"], Alder: ["20-64"], ContentsCode: ["0000089W", "0000089V"] },
    (k) => (k.ContentsCode === "0000089W" ? "arbetslosa" : "arbetskraft"),
  );
  const periods = t.years.map((y) => {
    if (y.version === "2025") return toPeriod(t, y, derive(y, (m) => pct(m.arbetslosa, m.arbetskraft)), key, "rate");
    // Räkna om antalen först och beräkna andelen sedan.
    const a = translateCounts(key, column(y, "arbetslosa"));
    const b = translateCounts(key, column(y, "arbetskraft"));
    const values = Object.fromEntries(Object.keys(b).map((c) => [c, pct(a[c], b[c])]));
    return { period: y.year, values, sourceUpdatedAt: t.updated, rawSha256: t.sha256, sourceGeoVersion: "RegSO 2020" };
  });
  return {
    meta: {
      id: "arbetsloshet_regso",
      title: "Arbetslöshet",
      definition:
        "Andel arbetslösa av arbetskraften (sysselsatta och arbetslösa), 20–64 år, enligt SCB:s årliga register (november). Det är inte samma sak som Arbetsförmedlingens månadssiffror.",
      unit: "procent",
      geoLevel: "RegSO",
      cadence: "ar",
      group: "Socioekonomi",
    },
    source: scbSource("TAB6680", "Arbetsmarknadsstatus efter bostadens belägenhet, årligt register"),
    periods,
  };
}

export async function lagEkonomiskStandard(key: KeyRow[]): Promise<DatasetInput> {
  const t = await fetchRegsoTable(
    "TAB6685",
    { Alder: ["tot"], ContentsCode: ["000008AC", "000008AE"] },
    (k) => (k.ContentsCode === "000008AC" ? "andel" : "antal"),
  );
  const periods = t.years.map((y) => {
    if (y.version === "2025") return toPeriod(t, y, column(y, "andel"), key, "rate");
    // Viktas med antal personer i populationen.
    const num = translateCounts(key, derive(y, (m) => (m.andel == null || m.antal == null ? null : (m.andel * m.antal) / 100)));
    const den = translateCounts(key, column(y, "antal"));
    const values = Object.fromEntries(Object.keys(den).map((c) => [c, pct(num[c], den[c])]));
    return { period: y.year, values, sourceUpdatedAt: t.updated, rawSha256: t.sha256, sourceGeoVersion: "RegSO 2020" };
  });
  return {
    meta: {
      id: "lag_ekonomisk_standard_regso",
      title: "Låg ekonomisk standard",
      definition:
        "Andel personer som lever i hushåll med en ekonomisk standard under 60 procent av medianen för riket (disponibel inkomst per konsumtionsenhet). Ersätter socioekonomiskt index, som SCB avvecklar.",
      unit: "procent",
      geoLevel: "RegSO",
      cadence: "ar",
      group: "Socioekonomi",
    },
    source: scbSource("TAB6685", "Låg respektive hög ekonomisk standard efter region"),
    periods,
  };
}

export async function sei(key: KeyRow[]): Promise<DatasetInput> {
  const t = await fetchRegsoTable("TAB6586", { ContentsCode: ["000008IT"] }, () => "index", {
    years: (all) => all.filter((y) => y >= "2020"),
  });
  return {
    meta: {
      id: "sei_regso",
      title: "Socioekonomiskt index (avvecklas)",
      definition:
        "SCB:s socioekonomiska index: medelvärdet av andelen med låg ekonomisk standard, andelen med förgymnasial utbildning och andelen med långvarigt ekonomiskt bistånd eller arbetslöshet. Högre värde betyder större utmaningar. SCB avvecklar indexet; använd låg ekonomisk standard i stället.",
      unit: "index",
      geoLevel: "RegSO",
      cadence: "ar",
      group: "Socioekonomi",
    },
    source: scbSource("TAB6586", "Socioekonomiskt index efter RegSO"),
    periods: t.years.map((y) => toPeriod(t, y, column(y, "index"), key, "rate")),
  };
}

export async function utbildning(): Promise<DatasetInput[]> {
  const t = await fetchRegsoTable(
    "TAB6534",
    { UtbildningsNiva: ["21", "3+4", "5", "6", "US"], ContentsCode: ["000007Z6"] },
    (k) => k.UtbildningsNiva,
  );
  const known = (m: Record<string, number | null>) => ["21", "3+4", "5", "6"].reduce((s, k) => s + (m[k] ?? 0), 0);
  const make = (id: string, title: string, definition: string, f: (m: Record<string, number | null>) => number | null): DatasetInput => ({
    meta: { id, title, definition, unit: "procent", geoLevel: "RegSO", cadence: "ar", group: "Socioekonomi" },
    source: scbSource("TAB6534", "Befolkning 25–65 år efter region och utbildningsnivå"),
    periods: t.years.map((y) => ({ period: y.year, values: derive(y, f), sourceUpdatedAt: t.updated, rawSha256: t.sha256 })),
  });
  return [
    make(
      "utbildning_forgymnasial_regso",
      "Förgymnasial utbildning",
      "Andel av befolkningen 25–65 år vars högsta utbildning är förgymnasial (grundskola eller motsvarande). Personer utan känd utbildningsnivå räknas inte med i nämnaren.",
      (m) => pct(m["21"], known(m)),
    ),
    make(
      "utbildning_eftergymnasial_regso",
      "Eftergymnasial utbildning",
      "Andel av befolkningen 25–65 år med eftergymnasial utbildning, oavsett längd. Personer utan känd utbildningsnivå räknas inte med i nämnaren.",
      (m) => pct((m["5"] ?? 0) + (m["6"] ?? 0), known(m)),
    ),
  ];
}

const VAL = [
  { id: "riksdag", titel: "riksdagsvalet", regso: "000004WU", kommun: "ME0104B8" },
  { id: "region", titel: "regionvalet", regso: "000004WV", kommun: "ME0104C5" },
  { id: "kommun", titel: "kommunvalet", regso: "000004WW", kommun: "ME0104C6" },
] as const;

/** Valdeltagande per RegSO (registerbaserat, SCB). Bara valdeltagande, aldrig partiresultat. */
export async function valdeltagandeRegso(key: KeyRow[]): Promise<DatasetInput[]> {
  const t = await fetchRegsoTable(
    "TAB5748",
    { Bakgrund: ["tot18-"], Kon: ["1+2"], ContentsCode: VAL.map((v) => v.regso) },
    (k) => k.ContentsCode,
  );
  return VAL.map((v) => ({
    meta: {
      id: `valdeltagande_${v.id}_regso`,
      title: `Valdeltagande i ${v.titel}`,
      definition: `Andel röstberättigade 18 år och äldre som röstade i ${v.titel}, efter var de var folkbokförda den 31 december valåret. Siffrorna avviker något från den officiella valstatistiken. SCB publicerar 2026 års siffror per RegSO först om några år.`,
      unit: "procent",
      geoLevel: "RegSO",
      cadence: "val",
      group: "Demokrati",
    },
    source: scbSource("TAB5748", "Valdeltagande i val till riksdag, kommun och region efter RegSO"),
    periods: t.years.map((y) => toPeriod(t, y, column(y, v.regso), key, "rate")),
  }));
}

/** Officiellt valdeltagande per kommun, inklusive 2026. */
export async function valdeltagandeKommun(): Promise<DatasetInput[]> {
  const id = "TAB2707";
  const meta = await getMetadata(id);
  const years = meta.dimensions.Tid.codes.filter((y) => y >= "2010");
  const kommuner = meta.dimensions.Region.codes.filter(regionCode.isKommun);
  const data = await getData(id, { Region: kommuner, ContentsCode: VAL.map((v) => v.kommun), Tid: years });
  return VAL.map((v) => {
    const periods: PeriodInput[] = years.map((y) => ({
      period: y,
      values: Object.fromEntries(
        data.rows.filter((r) => r.keys.Tid === y && r.keys.ContentsCode === v.kommun).map((r) => [r.keys.Region, r.value]),
      ),
      sourceUpdatedAt: data.updated,
      rawSha256: data.sha256,
    }));
    return {
      meta: {
        id: `valdeltagande_${v.id}_kommun`,
        title: `Valdeltagande i ${v.titel}, kommun`,
        definition: `Officiellt valdeltagande i ${v.titel} per kommun: andel röstberättigade som röstade. Hela kommunen får samma värde på kartan.`,
        unit: "procent",
        geoLevel: "kommun",
        cadence: "val",
        group: "Demokrati",
      },
      source: scbSource(id, "Valdeltagande i riksdags-, region- och kommunfullmäktigval efter region"),
      periods,
    } satisfies DatasetInput;
  });
}

/** Folkmängd per kommun, för nämnare i kommundataset. */
export async function folkmangdKommun(year: string) {
  const meta = await getMetadata("TAB6574");
  const kommuner = meta.dimensions.Region.codes.filter(regionCode.isKommun);
  const d = await getData("TAB6574", { Region: kommuner, Alder: ["totalt"], Kon: ["1+2"], ContentsCode: ["000007Y7"], Tid: [year] });
  return new Map(d.rows.map((r) => [r.keys.Region, r.value]));
}

/**
 * Arbetslöshet per kommun och månad (BAS, preliminär statistik). Samma
 * registermetod som den årliga RegSO-serien men uppdateras varje månad, så
 * den visar läget nu. Finns inte under kommunnivå.
 */
export async function arbetsloshetKommunManad(): Promise<DatasetInput> {
  const id = "TAB5663";
  const meta = await getMetadata(id);
  const kommuner = meta.dimensions.Region.codes.filter(regionCode.isKommun);
  const months = meta.dimensions.Tid.codes;
  const data = await getData(id, { Region: kommuner, NyckeltalSCB: ["BAS03"], ContentsCode: ["000007AN"], Tid: months });
  return {
    meta: {
      id: "arbetsloshet_kommun_manad",
      title: "Arbetslöshet per månad, kommun",
      definition:
        "Andel arbetslösa av arbetskraften 20–65 år per kommun och månad, enligt SCB:s Befolkningens arbetsmarknadsstatus (BAS). Preliminär statistik som kan revideras. Hela kommunen får samma värde på kartan; per RegSO finns bara årliga siffror.",
      unit: "procent",
      geoLevel: "kommun",
      cadence: "manad",
      group: "Socioekonomi",
    },
    source: scbSource(id, "Nyckeltal från Befolkningens arbetsmarknadsstatus (BAS), preliminär statistik"),
    periods: months.map((m) => ({
      period: m.replace("M", "-"),
      values: Object.fromEntries(data.rows.filter((r) => r.keys.Tid === m).map((r) => [r.keys.Region, r.value])),
      sourceUpdatedAt: data.updated,
      rawSha256: data.sha256,
    })),
  };
}
