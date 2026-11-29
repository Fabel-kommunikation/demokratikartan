/**
 * Hjälpfunktioner för SCB-tabeller som finns på både RegSO 2020 och RegSO 2025.
 *
 * SCB publicerar referensår till och med 2023 på RegSO 2020 (koder som
 * "0114R001") och från 2024 på RegSO 2025 ("0114R001_RegSO2025"). Tabellerna
 * innehåller båda koduppsättningarna; för år utan data på en indelning är
 * värdena tomma eller 0. Varje år läses från den indelning som har data.
 */
import { getData, getMetadata, regionCode, type TableMeta } from "../lib/pxweb";

export type Measures = Record<string, number | null>;
export type YearData = { year: string; version: "2025" | "2020"; byCode: Map<string, Measures> };
export type RegsoTable = { meta: TableMeta; updated: string; sha256: string; years: YearData[] };

/**
 * Hämtar en tabell för alla RegSO (båda versionerna).
 * `measure` ger varje cell ett namn (t.ex. "arbetslosa") eller null för att hoppa över den.
 */
export async function fetchRegsoTable(
  tableId: string,
  selection: Record<string, string[]>,
  measure: (keys: Record<string, string>) => string | null,
  { years }: { years?: (all: string[]) => string[] } = {},
): Promise<RegsoTable> {
  const meta = await getMetadata(tableId);
  const regions = meta.dimensions.Region.codes.filter((c) => regionCode.isRegso2020(c) || regionCode.isRegso2025(c));
  const allYears = meta.dimensions.Tid.codes;
  const tid = years ? years(allYears) : allYears;
  const data = await getData(tableId, { Region: regions, ...selection, Tid: tid });

  const by = new Map<string, { v25: Map<string, Measures>; v20: Map<string, Measures> }>();
  for (const r of data.rows) {
    const m = measure(r.keys);
    if (!m) continue;
    const y = r.keys.Tid;
    const e = by.get(y) ?? by.set(y, { v25: new Map(), v20: new Map() }).get(y)!;
    const target = regionCode.isRegso2025(r.keys.Region) ? e.v25 : e.v20;
    const code = regionCode.strip(r.keys.Region);
    const rec = target.get(code) ?? target.set(code, {}).get(code)!;
    rec[m] = r.value;
  }

  const hasData = (m: Map<string, Measures>) => {
    let n = 0;
    for (const rec of m.values()) if (Object.values(rec).some((v) => v !== null && v !== 0)) n++;
    return n > m.size / 2;
  };
  const out: YearData[] = [];
  for (const y of tid) {
    const e = by.get(y);
    if (!e) continue;
    if (hasData(e.v25)) out.push({ year: y, version: "2025", byCode: e.v25 });
    else if (hasData(e.v20)) out.push({ year: y, version: "2020", byCode: e.v20 });
  }
  return { meta, updated: data.updated, sha256: data.sha256, years: out };
}

/** Plockar ut ett mått per kod. */
export const column = (y: YearData, name: string): Record<string, number | null> =>
  Object.fromEntries([...y.byCode].map(([c, m]) => [c, m[name] ?? null]));

/** Beräknar ett värde per kod från flera mått. */
export const derive = (y: YearData, f: (m: Measures) => number | null): Record<string, number | null> =>
  Object.fromEntries([...y.byCode].map(([c, m]) => [c, f(m)]));

export const pct = (num: number | null | undefined, den: number | null | undefined, decimals = 1) =>
  num == null || den == null || den <= 0 ? null : Math.round((num / den) * 100 * 10 ** decimals) / 10 ** decimals;
