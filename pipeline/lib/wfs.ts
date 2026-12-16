/**
 * Hämtar SCB:s öppna geodata (WFS på geodata.scb.se) som GeoJSON i WGS 84.
 * Filerna sparas i .cache/geo/ så att upprepade körningar inte laddar ner
 * 50–80 MB varje gång. Cachen ingår inte i repot.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fetchWithRetry } from "./http";

export const WFS_URL = "https://geodata.scb.se/geoserver/stat/wfs";
export const CACHE_DIR = resolve(".cache/geo");

/** Lager: RegSO_2025, DeSO_2025, RegSO_2020, DeSO_2018. Returnerar sökväg till GeoJSON-filen. */
export async function wfsLayer(layer: string, { refresh = false } = {}): Promise<string> {
  mkdirSync(CACHE_DIR, { recursive: true });
  const file = join(CACHE_DIR, `${layer}.geojson`);
  if (existsSync(file) && !refresh) return file;
  const url = `${WFS_URL}?service=WFS&version=2.0.0&request=GetFeature&outputFormat=application/json&srsName=EPSG:4326&typeNames=stat:${layer}`;
  console.log(`Hämtar ${layer} från SCB geodata …`);
  const res = await fetchWithRetry(url);
  const text = await res.text();
  const j = JSON.parse(text) as { features?: unknown[] };
  if (!j.features?.length) throw new Error(`Inga objekt i lagret ${layer}`);
  writeFileSync(file, text);
  return file;
}
