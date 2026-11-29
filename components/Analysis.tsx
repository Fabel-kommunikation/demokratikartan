"use client";
import type { Area } from "@/lib/data/client";
import type { ManifestDataset, PeriodFile } from "@/lib/data/schema";
import { formatPeriod, formatValue, median, numericValues } from "@/lib/data/stats";

type Props = {
  scope: Area[];
  scopeLabel: string;
  areas: Area[];
  datasets: ManifestDataset[];
  latest: Record<string, PeriodFile>;
  utanforskap: Set<string>;
};

/** Fördjupning: urvalet jämfört med utanförskapsområden, övriga områden och riket. */
export function Analysis({ scope, scopeLabel, areas, datasets, latest, utanforskap }: Props) {
  const regso = datasets.filter((d) => d.geoLevel === "RegSO");
  const inU = scope.filter((a) => utanforskap.has(a.code));
  const outU = scope.filter((a) => !utanforskap.has(a.code));
  const med = (d: ManifestDataset, list: Area[]) => {
    const f = latest[d.id];
    if (!f) return { m: null, n: 0 };
    const xs = numericValues(list.map((a) => f.values[a.code]));
    return { m: median(xs), n: xs.length };
  };
  const cell = (d: ManifestDataset, list: Area[]) => {
    const { m, n } = med(d, list);
    return (
      <td className="px-3 py-2 text-right">
        <span className={m === null ? "italic text-gray-400" : ""}>{list.length === 0 ? "–" : formatValue(m, d.unit)}</span>
        {list.length > 0 && <span className="block text-xs text-gray-400">{n} omr.</span>}
      </td>
    );
  };

  return (
    <section className="space-y-4 bg-white p-5">
      <div>
        <h2 className="text-lg font-semibold">Fördjupning: {scopeLabel}</h2>
        <p className="text-sm text-gray-600">
          Medianvärden för RegSO-områdena i urvalet. Utanförskapsområden ({inU.length} st) jämförs med övriga områden ({outU.length} st) och med hela riket ({areas.length} områden).
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-gray-700">
            <tr>
              <th scope="col" className="px-3 py-2 text-left">Mått</th>
              <th scope="col" className="px-3 py-2 text-left">Period</th>
              <th scope="col" className="px-3 py-2 text-right">Hela urvalet</th>
              <th scope="col" className="px-3 py-2 text-right">Utanförskapsområden</th>
              <th scope="col" className="px-3 py-2 text-right">Övriga områden</th>
              <th scope="col" className="px-3 py-2 text-right">Riket</th>
            </tr>
          </thead>
          <tbody>
            {regso.map((d) => (
              <tr key={d.id} className="border-t border-gray-100">
                <th scope="row" className="px-3 py-2 text-left font-medium">{d.title}</th>
                <td className="px-3 py-2 text-gray-600">{formatPeriod(d.latestPeriod)}</td>
                {cell(d, scope)}
                {cell(d, inU)}
                {cell(d, outU)}
                {cell(d, areas)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">Medianen påverkas inte av enstaka extrema områden. Antal områden med värde anges under varje siffra.</p>
    </section>
  );
}
