"use client";
import { useMemo, useState } from "react";
import type { Area } from "@/lib/data/client";
import type { ManifestDataset, PeriodFile } from "@/lib/data/schema";
import { formatValue } from "@/lib/data/stats";

type Props = {
  areas: Area[];
  datasets: ManifestDataset[];
  latest: Record<string, PeriodFile>;
  utanforskap: Set<string>;
  selected: string | null;
  onSelect: (code: string) => void;
};

const PAGE = 100;

export function AreaTable({ areas, datasets, latest, utanforskap, selected, onSelect }: Props) {
  const [sortKey, setSortKey] = useState<string>("name");
  const [asc, setAsc] = useState(true);
  const [shown, setShown] = useState(PAGE);
  const cols = datasets.filter((d) => d.geoLevel === "RegSO");

  const rows = useMemo(() => {
    const get = (a: Area): string | number | null => {
      if (sortKey === "name") return a.name;
      if (sortKey === "kommun") return a.kommunName;
      const v = latest[sortKey]?.values[a.code];
      return typeof v === "number" ? v : null;
    };
    return [...areas].sort((a, b) => {
      const x = get(a), y = get(b);
      if (x === null) return 1; // saknade värden alltid sist
      if (y === null) return -1;
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "sv");
      return asc ? c : -c;
    });
  }, [areas, latest, sortKey, asc]);

  const header = (key: string, label: string) => (
    <th key={key} scope="col" className="whitespace-nowrap px-3 py-2 text-left font-semibold">
      <button
        type="button"
        onClick={() => (sortKey === key ? setAsc(!asc) : (setSortKey(key), setAsc(true)))}
        aria-sort={sortKey === key ? (asc ? "ascending" : "descending") : undefined}
      >
        {label} {sortKey === key ? (asc ? "▲" : "▼") : ""}
      </button>
    </th>
  );

  return (
    <section className="border-t border-gray-200 bg-white p-4">
      <h2 className="mb-2 text-base font-semibold">Alla områden i urvalet ({areas.length})</h2>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-gray-700">
            <tr>
              {header("name", "RegSO")}
              {header("kommun", "Kommun")}
              {cols.map((d) => header(d.id, d.title))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((a) => (
              <tr
                key={a.code}
                onClick={() => onSelect(a.code)}
                className={`cursor-pointer border-t border-gray-100 hover:bg-indigo-50 ${selected === a.code ? "bg-indigo-50" : ""}`}
              >
                <td className="px-3 py-1.5">
                  {a.name}
                  {utanforskap.has(a.code) && <span className="ml-1 text-xs text-red-800" title="Utanförskapsområde">●</span>}
                </td>
                <td className="px-3 py-1.5 text-gray-600">{a.kommunName}</td>
                {cols.map((d) => {
                  const v = latest[d.id]?.values[a.code] ?? null;
                  return (
                    <td key={d.id} className={`whitespace-nowrap px-3 py-1.5 text-right ${v === null ? "italic text-gray-400" : ""}`}>
                      {v === null ? "–" : formatValue(v, d.unit)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE)} className="mt-3 rounded border border-gray-300 px-3 py-1 text-sm">
          Visa fler ({rows.length - shown} kvar)
        </button>
      )}
      <p className="mt-2 text-xs text-gray-500">– betyder att uppgift saknas. Mått på kommunnivå visas i sidopanelen.</p>
    </section>
  );
}
