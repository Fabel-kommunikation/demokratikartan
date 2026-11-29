"use client";
/**
 * /admin: visar när varje dataset senast lästes in och om kontrollerna gick igenom.
 * Sidan är inte länkad från sajten och indexeras inte, men den är inte hemlig
 * och kan inte ändra något. Första versionen (fas 1); fas 4 lägger till
 * aktualitet mot förväntad uppdateringstakt och länk till pipelinens körlogg.
 * "Senast inläst" ändras bara när innehållet ändras; nattliga körningar utan
 * nya siffror lämnar tiden orörd.
 */
import { useEffect, useState } from "react";
import { loadManifest } from "@/lib/data/client";
import type { Manifest } from "@/lib/data/schema";
import { formatPeriod } from "@/lib/data/stats";

const STATUS_STYLE: Record<string, string> = {
  ok: "bg-green-50 text-green-800 ring-green-200",
  varning: "bg-amber-50 text-amber-900 ring-amber-200",
  fel: "bg-red-50 text-red-800 ring-red-200",
  testdata: "bg-gray-100 text-gray-700 ring-gray-300",
};
const STATUS_TEXT: Record<string, string> = { ok: "OK", varning: "Varning", fel: "Fel", testdata: "Testdata" };
const CADENCE: Record<string, string> = { manad: "Månad", kvartal: "Kvartal", ar: "År", val: "Vart fjärde år", "vid-behov": "Vid behov" };

const dt = (s: string) => new Date(s).toLocaleString("sv-SE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Stockholm" });

export function AdminTable() {
  const [m, setM] = useState<Manifest>();
  const [err, setErr] = useState<string>();
  useEffect(() => {
    loadManifest().then(setM).catch((e: Error) => setErr(e.message));
  }, []);
  if (err) return <p className="p-6 text-red-700">Kunde inte läsa manifestet: {err}</p>;
  if (!m) return <p className="p-6">Laddar…</p>;

  return (
    <main className="mx-auto max-w-7xl space-y-4 p-6">
      <header>
        <h1 className="text-2xl font-bold">Datastatus</h1>
        <p className="text-sm text-gray-600">
          Senast publicerad {dt(m.generatedAt)} (svensk tid). {m.datasets.length} dataset.
          {m.containsTestData && " Sajten innehåller fortfarande testdata från den gamla appen."}
        </p>
      </header>
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-gray-700">
            <tr>
              <th scope="col" className="px-3 py-2">Dataset</th>
              <th scope="col" className="px-3 py-2">Källa</th>
              <th scope="col" className="px-3 py-2">Senaste period</th>
              <th scope="col" className="px-3 py-2">Takt</th>
              <th scope="col" className="px-3 py-2">Senast inläst</th>
              <th scope="col" className="px-3 py-2">Ändrad i källan</th>
              <th scope="col" className="px-3 py-2">Täckning</th>
              <th scope="col" className="px-3 py-2">Kontroll</th>
            </tr>
          </thead>
          <tbody>
            {m.datasets.map((d) => {
              const p = d.periods.find((x) => x.period === d.latestPeriod) ?? d.periods.at(-1)!;
              const notes = [...p.validation.errors, ...p.validation.warnings];
              return (
                <tr key={d.id} className="border-t border-gray-100 align-top">
                  <td className="px-3 py-2">
                    <div className="font-medium">{d.title}</div>
                    <div className="text-xs text-gray-500">{d.id} · {d.geoLevel}{p.sourceGeoVersion ? ` · omräknad från ${p.sourceGeoVersion}` : ""}</div>
                  </td>
                  <td className="px-3 py-2">
                    {d.source.url ? <a className="underline" href={d.source.url}>{d.source.label}</a> : d.source.label}
                    {d.source.file && <div className="text-xs text-gray-500">{d.source.file}</div>}
                  </td>
                  <td className="px-3 py-2">{formatPeriod(d.latestPeriod)}</td>
                  <td className="px-3 py-2">{CADENCE[d.cadence]}</td>
                  <td className="whitespace-nowrap px-3 py-2">{dt(p.fetchedAt)}</td>
                  <td className="whitespace-nowrap px-3 py-2">{p.sourceUpdatedAt ? dt(p.sourceUpdatedAt) : <span className="text-gray-400">okänt</span>}</td>
                  <td className="whitespace-nowrap px-3 py-2">{p.coverage.withValue} av {p.coverage.expected}</td>
                  <td className="px-3 py-2">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${STATUS_STYLE[p.validation.status]}`}>{STATUS_TEXT[p.validation.status]}</span>
                    {notes.length > 0 && (
                      <details className="mt-1 text-xs text-gray-600">
                        <summary className="cursor-pointer">{notes.length} anmärkningar</summary>
                        <ul className="mt-1 list-disc pl-4">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
                      </details>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
