import type { Manifest } from "@/lib/data/schema";
import { formatPeriod } from "@/lib/data/stats";

const STATUS: Record<string, string> = { ok: "Kontrollerad", varning: "Kontrollerad, med varningar", fel: "Fel", testdata: "Testdata, ej verifierad" };

export function DataSources({ manifest }: { manifest: Manifest }) {
  return (
    <section className="space-y-4 bg-white p-5">
      <h2 className="text-lg font-semibold">Datakällor</h2>
      <p className="text-sm text-gray-600">
        Alla siffror på sajten kommer från källorna nedan. För varje mått anges vilka perioder som finns och när datan senast lästes in.
      </p>
      <ul className="space-y-4">
        {manifest.datasets.map((d) => {
          const last = d.periods.at(-1)!;
          return (
            <li key={d.id} className="rounded-lg border border-gray-200 p-4">
              <h3 className="font-semibold">{d.title}</h3>
              {d.provisional && (
                <p className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-sm text-amber-900">
                  <strong>Tillfällig uppskattning.</strong> {d.provisional}
                </p>
              )}
              <p className="mt-1 text-sm text-gray-700">{d.definition}</p>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-gray-500">Källa</dt>
                <dd>{d.source.url ? <a className="underline" href={d.source.url}>{d.source.label}</a> : d.source.label}</dd>
                <dt className="text-gray-500">Nivå</dt>
                <dd>
                  {d.geoLevel === "RegSO" ? `RegSO (${last.geoVersion})` : d.geoLevel}
                  {(() => {
                    const translated = d.periods.filter((p) => p.sourceGeoVersion);
                    if (!translated.length) return null;
                    return (
                      <span className="block text-gray-600">
                        {translated.map((p) => formatPeriod(p.period)).join(", ")}: omräknat från {translated[0].sourceGeoVersion} med befolkningsviktad nyckel
                      </span>
                    );
                  })()}
                </dd>
                <dt className="text-gray-500">Perioder</dt>
                <dd>{d.periods.map((p) => formatPeriod(p.period)).join(", ")}</dd>
                <dt className="text-gray-500">Inläst</dt>
                <dd>{new Date(last.fetchedAt).toLocaleDateString("sv-SE")}</dd>
                <dt className="text-gray-500">Status</dt>
                <dd>{STATUS[last.validation.status]}</dd>
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
