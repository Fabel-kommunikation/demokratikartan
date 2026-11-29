"use client";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { LAN } from "@/lib/geo/lan";
import { loadAreas, loadManifest, loadPeriod, loadTopology, useLatestValues, type Area } from "@/lib/data/client";
import type { Manifest, ManifestDataset, PeriodFile } from "@/lib/data/schema";
import { classOf, formatPeriod, formatValue, median, numericValues, quantileBreaks } from "@/lib/data/stats";
import { DetailPanel } from "./DetailPanel";
import { AreaTable } from "./AreaTable";
import { Analysis } from "./Analysis";
import { DataSources } from "./DataSources";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-sm text-gray-500">Laddar karta…</div>,
});

export const PALETTE = ["#edf8fb", "#b3cde3", "#8c96c6", "#8856a7", "#810f7c"];
export const MISSING = "#d1d5db";

type Tab = "karta" | "fordjupning" | "datakallor";

/** Värde för ett område, oavsett om datasetet finns på RegSO- eller kommunnivå. */
export function valueFor(area: Area, ds: ManifestDataset, file: PeriodFile | undefined) {
  if (!file) return undefined;
  const key = ds.geoLevel === "kommun" ? area.kommunCode : area.code;
  return file.values[key] ?? null;
}

export function Dashboard({ embed = false }: { embed?: boolean }) {
  const [manifest, setManifest] = useState<Manifest>();
  const [areas, setAreas] = useState<Area[]>();
  const [topology, setTopology] = useState<unknown>();
  const [error, setError] = useState<string>();

  const [lan, setLan] = useState("");
  const [kommun, setKommun] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [metricId, setMetricId] = useState("");
  const [period, setPeriod] = useState("");
  const [onlyUtanforskap, setOnlyUtanforskap] = useState(false);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<Tab>("karta");
  const [metricFile, setMetricFile] = useState<PeriodFile>();

  useEffect(() => {
    Promise.all([loadManifest(), loadAreas(), loadTopology()])
      .then(([m, a, t]) => {
        setManifest(m);
        setAreas(a.areas);
        setTopology(t);
        const first = m.datasets.find((d) => d.unit !== "kategori");
        if (first) setMetricId(first.id);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const numeric = useMemo(() => manifest?.datasets.filter((d) => d.unit !== "kategori") ?? [], [manifest]);
  const allDatasets = useMemo(() => manifest?.datasets, [manifest]);
  const latest = useLatestValues(allDatasets);
  const metric = numeric.find((d) => d.id === metricId);

  // Byt period till senaste när måttet byts
  useEffect(() => {
    if (metric) setPeriod(metric.latestPeriod);
  }, [metric]);

  useEffect(() => {
    if (!metric || !period) return;
    let alive = true;
    loadPeriod(metric.id, period).then((f) => alive && setMetricFile(f));
    return () => {
      alive = false;
    };
  }, [metric, period]);

  const utanforskap = useMemo(() => {
    const f = latest["utanforskap_regso"];
    return new Set(f ? Object.keys(f.values) : []);
  }, [latest]);

  const kommuner = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of areas ?? []) if (!lan || a.lanCode === lan) m.set(a.kommunCode, a.kommunName);
    return [...m].sort((a, b) => a[1].localeCompare(b[1], "sv"));
  }, [areas, lan]);

  /** Områden i det geografiska urvalet (utan sökning). */
  const scope = useMemo(
    () =>
      (areas ?? []).filter(
        (a) =>
          (!lan || a.lanCode === lan) &&
          (!kommun || a.kommunCode === kommun) &&
          (!onlyUtanforskap || utanforskap.has(a.code)),
      ),
    [areas, lan, kommun, onlyUtanforskap, utanforskap],
  );
  const visible = useMemo(() => new Set(scope.map((a) => a.code)), [scope]);
  /** Samma urval utan utanförskapsfiltret, för jämförelser i Fördjupning. */
  const geoScope = useMemo(
    () => (areas ?? []).filter((a) => (!lan || a.lanCode === lan) && (!kommun || a.kommunCode === kommun)),
    [areas, lan, kommun],
  );

  const breaks = useMemo(() => {
    if (!metric || !metricFile || !areas) return [];
    // Klassgränser från hela landet, så att färgerna betyder samma sak i alla urval.
    return quantileBreaks(numericValues(areas.map((a) => valueFor(a, metric, metricFile))));
  }, [metric, metricFile, areas]);

  const fillByCode = useMemo(() => {
    const m = new Map<string, string>();
    if (!metric || !metricFile || !areas) return m;
    for (const a of areas) {
      const v = valueFor(a, metric, metricFile);
      if (typeof v === "number") m.set(a.code, PALETTE[classOf(v, breaks)]);
    }
    return m;
  }, [metric, metricFile, areas, breaks]);

  const areaByCode = useMemo(() => new Map((areas ?? []).map((a) => [a.code, a])), [areas]);
  const selectedArea = selected ? areaByCode.get(selected) : undefined;

  const searchHits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < 2 || !areas) return [];
    return areas
      .filter((a) => a.code.toLowerCase().includes(q) || a.name.toLowerCase().includes(q) || a.kommunName.toLowerCase().includes(q))
      .slice(0, 8);
  }, [search, areas]);

  if (error) return <p className="p-6 text-red-700">Kunde inte ladda data: {error}</p>;
  if (!manifest || !areas || !topology) return <p className="p-6 text-gray-600">Laddar data…</p>;

  const scopeValues = metric && metricFile ? numericValues(scope.map((a) => valueFor(a, metric, metricFile))) : [];
  const scopeLabel = kommun
    ? kommuner.find(([c]) => c === kommun)?.[1]
    : lan
      ? LAN[lan]
      : "Hela Sverige";

  const sidebar = (
    <aside className="w-full space-y-6 border-gray-200 bg-white p-5 md:h-screen md:w-80 md:flex-shrink-0 md:overflow-y-auto md:border-r">
      <h1 className="text-lg font-bold text-gray-900">Demokratikartan</h1>

      <div className="relative">
        <label htmlFor="sok" className="mb-1 block text-sm font-medium">Sök område eller kommun</label>
        <input
          id="sok"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="T.ex. Sundbyberg eller 1480R123"
          className="w-full rounded-lg border border-gray-300 p-2 text-sm"
        />
        {searchHits.length > 0 && (
          <ul className="absolute z-[1000] mt-1 w-full rounded-lg border border-gray-200 bg-white shadow-lg">
            {searchHits.map((a) => (
              <li key={a.code}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left text-sm hover:bg-gray-50"
                  onClick={() => {
                    setLan(a.lanCode);
                    setKommun(a.kommunCode);
                    setSelected(a.code);
                    setSearch("");
                  }}
                >
                  {a.name} <span className="text-gray-500">· {a.kommunName}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <fieldset className="space-y-3">
        <legend className="mb-2 border-b pb-1 text-base font-semibold">Geografiskt urval</legend>
        <div>
          <label htmlFor="lan" className="mb-1 block text-sm font-medium">Län</label>
          <select id="lan" value={lan} onChange={(e) => { setLan(e.target.value); setKommun(""); setSelected(null); }} className="w-full rounded-lg border border-gray-300 p-2 text-sm">
            <option value="">Hela Sverige</option>
            {Object.entries(LAN).map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="kommun" className="mb-1 block text-sm font-medium">Kommun</label>
          <select id="kommun" value={kommun} onChange={(e) => { setKommun(e.target.value); setSelected(null); }} className="w-full rounded-lg border border-gray-300 p-2 text-sm">
            <option value="">Alla kommuner</option>
            {kommuner.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={onlyUtanforskap} onChange={(e) => setOnlyUtanforskap(e.target.checked)} />
          <span>Visa bara utanförskapsområden <span className="text-gray-500">({utanforskap.size} i landet)</span></span>
        </label>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-2 border-b pb-1 text-base font-semibold">Nyckeltal</legend>
        <div>
          <label htmlFor="matt" className="mb-1 block text-sm font-medium">Färga kartan efter</label>
          <select id="matt" value={metricId} onChange={(e) => setMetricId(e.target.value)} className="w-full rounded-lg border border-gray-300 p-2 text-sm">
            {[...new Set(numeric.map((d) => d.group))].map((g) => (
              <optgroup key={g} label={g}>
                {numeric.filter((d) => d.group === g).map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
        {metric && metric.periods.length > 1 && (
          <div>
            <label htmlFor="period" className="mb-1 block text-sm font-medium">Period</label>
            <select id="period" value={period} onChange={(e) => setPeriod(e.target.value)} className="w-full rounded-lg border border-gray-300 p-2 text-sm">
              {[...metric.periods].reverse().map((p) => <option key={p.period} value={p.period}>{formatPeriod(p.period)}</option>)}
            </select>
          </div>
        )}
        {metric && <Legend metric={metric} period={period} breaks={breaks} />}
      </fieldset>
    </aside>
  );

  const content = (
    <div className="flex min-w-0 flex-1 flex-col md:h-screen md:overflow-y-auto">
      <div className="grid grid-cols-2 gap-3 border-b border-gray-200 bg-gray-50 p-4 lg:grid-cols-4">
        <Kpi label="Urval" value={scopeLabel ?? ""} sub={`${scope.length} RegSO-områden`} />
        <Kpi
          label={metric ? `Median, ${metric.title.toLowerCase()}` : "Median"}
          value={metric ? formatValue(median(scopeValues), metric.unit) : "–"}
          sub={metric ? `${formatPeriod(period)} · ${scopeValues.length} av ${scope.length} områden har värde` : ""}
        />
        <Kpi label="Utanförskapsområden" value={String(scope.filter((a) => utanforskap.has(a.code)).length)} sub="i urvalet" />
        {(() => {
          const ds = manifest.datasets.find((d) => d.id === "bibliotek_besok_kommun");
          const f = latest["bibliotek_besok_kommun"];
          if (!ds || !f) return <Kpi label="Biblioteksbesök" value="–" sub="" />;
          const codes = kommun ? [kommun] : [...new Set(geoScope.map((a) => a.kommunCode))];
          const xs = numericValues(codes.map((c) => f.values[c]));
          return (
            <Kpi
              label="Fysiska biblioteksbesök"
              value={formatValue(kommun ? (xs[0] ?? null) : median(xs), ds.unit)}
              sub={`${formatPeriod(ds.latestPeriod)} · ${kommun ? "kommunen" : `median av ${xs.length} kommuner`}`}
            />
          );
        })()}
      </div>

      {!embed && (
        <nav className="flex gap-1 border-b border-gray-200 bg-white px-4" aria-label="Flikar">
          {([["karta", "Karta"], ["fordjupning", "Fördjupning"], ["datakallor", "Datakällor"]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              aria-current={tab === id ? "page" : undefined}
              className={`border-b-2 px-4 py-3 text-sm font-medium ${tab === id ? "border-indigo-700 text-indigo-800" : "border-transparent text-gray-600 hover:text-gray-900"}`}
            >
              {label}
            </button>
          ))}
        </nav>
      )}

      {(embed || tab === "karta") && (
        <>
          <div className="flex flex-col lg:flex-row">
            <div className="h-[60vh] min-h-[360px] flex-1 lg:h-[calc(100vh-260px)]">
              <MapView
                topology={topology}
                fillByCode={fillByCode}
                missingColor={MISSING}
                visible={visible}
                outlined={utanforskap}
                selected={selected}
                fitCodes={selected ? [selected] : scope.map((a) => a.code)}
                fitKey={`${lan}|${kommun}|${onlyUtanforskap}|${selected ?? ""}`}
                onSelect={(code) => setSelected(code)}
                labelFor={(code) => {
                  const a = areaByCode.get(code);
                  if (!a || !metric) return code;
                  return `${a.name}, ${a.kommunName}: ${formatValue(valueFor(a, metric, metricFile), metric.unit)}`;
                }}
              />
            </div>
            <div className="border-gray-200 bg-white lg:w-96 lg:border-l">
              <DetailPanel area={selectedArea} datasets={manifest.datasets} latest={latest} areas={areas} />
            </div>
          </div>
          {!embed && metric && (
            <AreaTable areas={scope} datasets={numeric} latest={latest} utanforskap={utanforskap} onSelect={setSelected} selected={selected} />
          )}
        </>
      )}
      {!embed && tab === "fordjupning" && <Analysis scope={geoScope} scopeLabel={scopeLabel ?? ""} areas={areas} datasets={numeric} latest={latest} utanforskap={utanforskap} />}
      {!embed && tab === "datakallor" && <DataSources manifest={manifest} />}
    </div>
  );

  return (
    <>
      {manifest.containsTestData && (
        <div role="status" className="border-b border-amber-300 bg-amber-50 px-5 py-2 text-sm text-amber-900">
          <strong>Testversion.</strong> Siffrorna kommer från den gamla appen och är inte verifierade. Använd dem inte som beslutsunderlag ännu.
        </div>
      )}
      <main className="flex min-h-screen flex-col bg-gray-50 md:flex-row">
        {sidebar}
        {content}
      </main>
    </>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3">
      <p className="text-xs font-semibold uppercase text-gray-500">{label}</p>
      <p className="mt-1 truncate text-xl font-bold text-gray-900">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{sub}</p>
    </div>
  );
}

function Legend({ metric, period, breaks }: { metric: ManifestDataset; period: string; breaks: number[] }) {
  const edges = [null, ...breaks, null];
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs">
      <p className="mb-2 font-semibold text-gray-700">
        {metric.title}, {formatPeriod(period)}
        {metric.geoLevel === "kommun" && " (kommunnivå)"}
      </p>
      {metric.provisional && <ProvisionalNote text={metric.provisional} />}
      <ul className="space-y-1">
        {edges.slice(0, -1).map((lo, i) => {
          const hi = edges[i + 1];
          const text =
            lo === null && hi === null ? "alla värden"
            : lo === null ? `under ${formatValue(hi, metric.unit)}`
            : hi === null ? `${formatValue(lo, metric.unit)} och mer`
            : `${formatValue(lo, metric.unit)} till ${formatValue(hi, metric.unit)}`;
          return (
            <li key={i} className="flex items-center gap-2">
              <span className="h-4 w-4 flex-shrink-0 rounded border border-gray-300" style={{ background: PALETTE[i] }} />
              {text}
            </li>
          );
        }).reverse()}
        <li className="flex items-center gap-2 border-t border-gray-200 pt-1 italic text-gray-500">
          <span className="h-4 w-4 flex-shrink-0 rounded border border-gray-300" style={{ background: MISSING }} />
          Uppgift saknas
        </li>
        <li className="flex items-center gap-2 text-gray-700">
          <span className="h-4 w-4 flex-shrink-0 rounded border-2 border-dashed border-red-700" />
          Utanförskapsområde
        </li>
      </ul>
      <p className="mt-2 text-gray-500">Varje färg rymmer ungefär lika många områden i hela landet.</p>
      <p className="mt-1 text-gray-500">{metric.definition}</p>
    </div>
  );
}

/** Märkning för tillfälliga uppskattningar, så att de inte förväxlas med officiell statistik. */
export function ProvisionalNote({ text }: { text: string }) {
  return (
    <p className="mb-2 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-amber-900">
      <strong>Uppskattning.</strong> {text}
    </p>
  );
}
