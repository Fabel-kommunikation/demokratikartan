"use client";
import { useMemo } from "react";
import type { Area } from "@/lib/data/client";
import type { ManifestDataset, PeriodFile } from "@/lib/data/schema";
import { formatPeriod, formatValue, median, numericValues } from "@/lib/data/stats";
import { LAN } from "@/lib/geo/lan";

type Props = {
  area: Area | undefined;
  datasets: ManifestDataset[];
  latest: Record<string, PeriodFile>;
  areas: Area[];
};

/** Medianvärde per dataset för riket och per kommun, för jämförelser i panelen. */
function useReference(datasets: ManifestDataset[], latest: Record<string, PeriodFile>, areas: Area[]) {
  return useMemo(() => {
    const out: Record<string, { riket: number | null; kommun: Map<string, number | null> }> = {};
    for (const d of datasets) {
      const f = latest[d.id];
      if (!f || d.unit === "kategori") continue;
      if (d.geoLevel === "kommun") {
        out[d.id] = { riket: median(numericValues(Object.values(f.values))), kommun: new Map() };
        continue;
      }
      const byKommun = new Map<string, number[]>();
      for (const a of areas) {
        const v = f.values[a.code];
        if (typeof v !== "number") continue;
        (byKommun.get(a.kommunCode) ?? byKommun.set(a.kommunCode, []).get(a.kommunCode)!).push(v);
      }
      out[d.id] = {
        riket: median(numericValues(Object.values(f.values))),
        kommun: new Map([...byKommun].map(([k, xs]) => [k, median(xs)])),
      };
    }
    return out;
  }, [datasets, latest, areas]);
}

export function DetailPanel({ area, datasets, latest, areas }: Props) {
  const ref = useReference(datasets, latest, areas);
  if (!area) {
    return <p className="p-5 text-sm text-gray-600">Klicka på ett område på kartan eller i tabellen för att se alla nyckeltal.</p>;
  }
  const typ = datasets.find((d) => d.id === "geografityp_regso");
  const typValue = latest["geografityp_regso"]?.values[area.code];
  const isUtanforskap = latest["utanforskap_regso"]?.values[area.code] != null;
  const numeric = datasets.filter((d) => d.unit !== "kategori");
  const groups = [...new Set(numeric.map((d) => d.group))];

  return (
    <div className="space-y-4 p-5">
      <div>
        <h2 className="text-lg font-bold text-gray-900">{area.name}</h2>
        <p className="text-sm text-gray-600">
          {area.code} · {area.kommunName} · {LAN[area.lanCode]}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {typeof typValue === "string" && typ?.categories && (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">{typ.categories[typValue] ?? typValue}</span>
          )}
          {isUtanforskap && (
            <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800 ring-1 ring-red-200">Utanförskapsområde</span>
          )}
        </div>
      </div>
      {groups.map((g) => (
        <section key={g}>
          <h3 className="mb-2 border-b pb-1 text-sm font-semibold text-gray-800">{g}</h3>
          <dl className="space-y-3">
            {numeric.filter((d) => d.group === g).map((d) => {
              const f = latest[d.id];
              const v = f ? f.values[d.geoLevel === "kommun" ? area.kommunCode : area.code] ?? null : undefined;
              const r = ref[d.id];
              const kommunMedian = r?.kommun.get(area.kommunCode);
              return (
                <div key={d.id}>
                  <dt className="text-xs text-gray-600">
                    {d.title} <span className="text-gray-400">· {formatPeriod(d.latestPeriod)}{d.geoLevel === "kommun" ? " · kommunen" : ""}</span>
                    {d.provisional && (
                      <span className="ml-1 rounded bg-amber-100 px-1 text-[11px] font-medium text-amber-900" title={d.provisional}>
                        uppskattning
                      </span>
                    )}
                  </dt>
                  <dd className={`text-base font-semibold ${v === null ? "font-normal italic text-gray-500" : "text-gray-900"}`}>
                    {v === undefined ? "laddar…" : formatValue(v, d.unit)}
                  </dd>
                  {r && (
                    <dd className="text-xs text-gray-500">
                      {d.geoLevel !== "kommun" && kommunMedian != null && <>Kommunens median {formatValue(kommunMedian, d.unit)} · </>}
                      Rikets median {formatValue(r.riket, d.unit)}
                    </dd>
                  )}
                  <details className="text-xs text-gray-500">
                    <summary className="cursor-pointer">Om måttet</summary>
                    <p className="mt-1">{d.definition}</p>
                    <p className="mt-1">Källa: {d.source.url ? <a className="underline" href={d.source.url}>{d.source.label}</a> : d.source.label}</p>
                  </details>
                </div>
              );
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}
