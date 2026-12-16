/**
 * Klient för SCB:s PxWebApi 2.0 (https://statistikdatabasen.scb.se/api/v2/).
 * Hämtar metadata och data i json-stat2 och gör om svaret till rader.
 */
import { fetchWithRetry, sha256 } from "./http";

export const PXWEB_BASE = "https://statistikdatabasen.scb.se/api/v2";
const MAX_CELLS = 100_000; // API:ets gräns är 150 000 celler per anrop

export type Dimension = { label: string; codes: string[]; labels: Record<string, string> };
export type TableMeta = { id: string; label: string; updated: string; dimensions: Record<string, Dimension> };

export async function getMetadata(tableId: string): Promise<TableMeta> {
  const res = await fetchWithRetry(`${PXWEB_BASE}/tables/${tableId}/metadata?lang=sv`);
  const j = (await res.json()) as JsonStat;
  return { id: tableId, label: j.label, updated: j.updated, dimensions: dimensionsOf(j) };
}

type JsonStat = {
  label: string;
  updated: string;
  id: string[];
  size: number[];
  dimension: Record<string, { label: string; category: { index: Record<string, number> | string[]; label?: Record<string, string> } }>;
  value: (number | null)[] | Record<string, number | null>;
  status?: Record<string, string>;
};

function dimensionsOf(j: JsonStat): Record<string, Dimension> {
  const out: Record<string, Dimension> = {};
  for (const [id, d] of Object.entries(j.dimension)) {
    const idx = d.category.index;
    const codes = Array.isArray(idx) ? idx : Object.entries(idx).sort((a, b) => a[1] - b[1]).map(([k]) => k);
    out[id] = { label: d.label, codes, labels: d.category.label ?? {} };
  }
  return out;
}

/** En rad per cell: värdet för varje dimension plus cellvärdet. */
export type Row = Record<string, string> & { value: string };
export type Rows = { rows: { keys: Record<string, string>; value: number | null }[]; updated: string; sha256: string };

/** Gör om ett json-stat2-svar till rader. Exporteras för tester. */
export function parseJsonStat(j: JsonStat): { keys: Record<string, string>; value: number | null }[] {
  const dims = dimensionsOf(j);
  const ids = j.id;
  const sizes = j.size;
  const total = sizes.reduce((a, b) => a * b, 1);
  const values = Array.isArray(j.value) ? j.value : Array.from({ length: total }, (_, i) => (j.value as Record<string, number | null>)[i] ?? null);
  const status = j.status ?? {};
  const rows: { keys: Record<string, string>; value: number | null }[] = [];
  for (let i = 0; i < total; i++) {
    let rest = i;
    const keys: Record<string, string> = {};
    for (let d = ids.length - 1; d >= 0; d--) {
      keys[ids[d]] = dims[ids[d]].codes[rest % sizes[d]];
      rest = Math.floor(rest / sizes[d]);
    }
    // Statuskoder som ".." betyder att uppgift saknas eller är skyddad.
    const v = values[i];
    rows.push({ keys, value: status[i] !== undefined || v === null || v === undefined ? null : v });
  }
  return rows;
}

/**
 * Hämtar data för ett urval. Regionlistan delas upp så att varje anrop
 * håller sig under API:ets cellgräns.
 */
export async function getData(tableId: string, selection: Record<string, string[]>): Promise<Rows> {
  const regionKey = "Region";
  const regions = selection[regionKey] ?? [];
  const others = Object.entries(selection).filter(([k]) => k !== regionKey);
  const cellsPerRegion = others.reduce((a, [, v]) => a * v.length, 1);
  const chunkSize = Math.max(1, Math.floor(MAX_CELLS / cellsPerRegion));
  const chunks: string[][] = [];
  for (let i = 0; i < Math.max(regions.length, 1); i += chunkSize) chunks.push(regions.slice(i, i + chunkSize));

  const out: Rows = { rows: [], updated: "", sha256: "" };
  const hashes: string[] = [];
  for (const chunk of chunks) {
    const body = {
      selection: [
        ...(regions.length ? [{ variableCode: regionKey, valueCodes: chunk }] : []),
        ...others.map(([variableCode, valueCodes]) => ({ variableCode, valueCodes })),
      ],
    };
    const res = await fetchWithRetry(`${PXWEB_BASE}/tables/${tableId}/data?lang=sv&outputFormat=json-stat2`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    hashes.push(sha256(text));
    const j = JSON.parse(text) as JsonStat;
    out.updated = j.updated;
    out.rows.push(...parseJsonStat(j));
  }
  out.sha256 = sha256(hashes.join(""));
  return out;
}

/** Regionkoder i SCB:s tabeller efter indelning. */
export const regionCode = {
  /** RegSO 2025 heter t.ex. "0114R001_RegSO2025" i tabellerna. */
  isRegso2025: (c: string) => /^\d{4}R\d{3}_RegSO2025$/.test(c),
  isRegso2020: (c: string) => /^\d{4}R\d{3}$/.test(c),
  isDeso2025: (c: string) => /^\d{4}[ABC]\d{4}_DeSO2025$/.test(c),
  isKommun: (c: string) => /^\d{4}$/.test(c),
  strip: (c: string) => c.replace(/_(RegSO|DeSO)2025$/, ""),
};
