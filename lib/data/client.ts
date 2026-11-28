"use client";
/** Laddar publicerad data i webbläsaren. Allt läses från statiska filer. */
import { useEffect, useState } from "react";
import { Manifest, PeriodFile, type ManifestDataset } from "./schema";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export type Area = { code: string; name: string; kommunCode: string; kommunName: string; lanCode: string };
export type AreaIndex = { geoLevel: string; geoVersion: string; count: number; areas: Area[] };

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`Kunde inte hämta ${path} (${res.status})`);
  return res.json() as Promise<T>;
}

export const loadManifest = async () => Manifest.parse(await getJson("/data/published/manifest.json"));
export const loadAreas = () => getJson<AreaIndex>("/data/geo/omraden.json");
export const loadTopology = () => getJson<unknown>("/data/geo/regso.topo.json");

const periodCache = new Map<string, Promise<PeriodFile>>();
export function loadPeriod(datasetId: string, period: string): Promise<PeriodFile> {
  const key = `${datasetId}/${period}`;
  let p = periodCache.get(key);
  if (!p) {
    p = getJson(`/data/published/${key}.json`).then((d) => PeriodFile.parse(d));
    periodCache.set(key, p);
  }
  return p;
}

/** Hämtar senaste perioden för flera dataset på en gång. */
export function useLatestValues(datasets: ManifestDataset[] | undefined) {
  const [values, setValues] = useState<Record<string, PeriodFile>>({});
  useEffect(() => {
    if (!datasets) return;
    let alive = true;
    Promise.all(datasets.map((d) => loadPeriod(d.id, d.latestPeriod))).then((files) => {
      if (alive) setValues(Object.fromEntries(files.map((f) => [f.datasetId, f])));
    });
    return () => {
      alive = false;
    };
  }, [datasets]);
  return values;
}
