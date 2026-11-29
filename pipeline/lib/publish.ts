/**
 * Publicering: kontrollerar varje period, skriver periodfiler och manifest och
 * samlar en kontrollrapport (markdown) som används i pull requests.
 *
 * Regler:
 * - Okända områdeskoder tas bort (varning).
 * - Andelar utanför 0–100, eller en period där alla värden är 0, är fel.
 * - Täckning under 95 % ger varning, under 50 % fel.
 * - En period med fel publiceras inte. Finns en tidigare godkänd version av
 *   perioden ligger den kvar.
 * - fetchedAt ändras bara när innehållet ändras, så att en nattlig körning
 *   utan nya siffror inte ger någon ändring i repot.
 * - Ändrade värden i en redan publicerad period (SCB reviderar ibland)
 *   noteras i rapporten.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  Manifest,
  ManifestDataset,
  PeriodFile,
  type DatasetMeta,
  type PeriodEntry,
  type SourceInfo,
  type ValidationStatus,
} from "../../lib/data/schema";

export type Values = Record<string, number | string | null>;

export type PeriodInput = {
  period: string;
  values: Values;
  sourceUpdatedAt?: string;
  rawSha256?: string;
  /** Indelning i källan om värdena räknats om, t.ex. "RegSO 2020". */
  sourceGeoVersion?: string;
  warnings?: string[];
  errors?: string[];
};

export type DatasetInput = {
  meta: DatasetMeta;
  source: SourceInfo;
  periods: PeriodInput[];
  /** Listor som bara pekar ut vissa områden (t.ex. utanförskap). */
  partial?: boolean;
  expectedNext?: string;
};

export type Geography = { RegSO: Set<string>; kommun: Set<string>; geoVersion: string };

const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

export class Publisher {
  private datasets: ManifestDataset[] = [];
  private report: string[] = [];
  private changes: string[] = [];
  private previous: Manifest | undefined;
  readonly now = new Date().toISOString();

  constructor(
    private outDir: string,
    private geo: Geography,
  ) {
    const m = join(outDir, "manifest.json");
    if (existsSync(m)) {
      const parsed = Manifest.safeParse(JSON.parse(readFileSync(m, "utf8")));
      // Testdata från fas 1 räknas inte som tidigare version.
      if (parsed.success && !parsed.data.containsTestData) this.previous = parsed.data;
    }
  }

  private previousFile(id: string, period: string): PeriodFile | undefined {
    const f = join(this.outDir, id, `${period}.json`);
    if (!existsSync(f)) return undefined;
    const p = PeriodFile.safeParse(JSON.parse(readFileSync(f, "utf8")));
    return p.success ? p.data : undefined;
  }

  /** Registrerar ett dataset som inte kunde hämtas: tidigare version behålls. */
  failed(id: string, error: string) {
    const prev = this.previous?.datasets.find((d) => d.id === id);
    this.report.push(`### ❌ ${id}\n\nKunde inte hämtas: ${error}\n\n${prev ? "Tidigare publicerad version ligger kvar." : "Datasetet publiceras inte."}\n`);
    if (prev) this.datasets.push(prev);
  }

  add(input: DatasetInput) {
    const { meta, source } = input;
    const expected = meta.geoLevel === "RegSO" ? this.geo.RegSO : this.geo.kommun;
    const prevDs = this.previous?.datasets.find((d) => d.id === meta.id);
    const entries: { entry: PeriodEntry; file: PeriodFile | undefined }[] = [];
    const lines: string[] = [];

    for (const p of [...input.periods].sort((a, b) => a.period.localeCompare(b.period))) {
      const warnings = [...(p.warnings ?? [])];
      const errors = [...(p.errors ?? [])];
      const values: Values = {};
      const unknown: string[] = [];
      for (const [code, v] of Object.entries(p.values)) {
        if (!expected.has(code)) {
          if (v !== null) unknown.push(code);
          continue;
        }
        if (typeof v === "number" && !Number.isFinite(v)) {
          values[code] = null;
          continue;
        }
        if (meta.categories && v !== null && !(String(v) in meta.categories)) {
          warnings.push(`Ogiltig kategori "${v}" för ${code}, visas som saknad`);
          values[code] = null;
          continue;
        }
        values[code] = v;
      }
      if (unknown.length) warnings.push(`${unknown.length} okända områdeskoder borttagna: ${unknown.slice(0, 10).join(", ")}${unknown.length > 10 ? " …" : ""}`);
      if (!input.partial) for (const code of expected) if (!(code in values)) values[code] = null;
      if (input.partial) for (const code of Object.keys(values)) if (values[code] === null) delete values[code];

      const nums = Object.values(values).filter((v): v is number => typeof v === "number");
      const withValue = Object.values(values).filter((v) => v !== null).length;
      const expectedCount = input.partial ? withValue : expected.size;
      if (!input.partial) {
        const share = withValue / expected.size;
        if (share < 0.5) errors.push(`Bara ${withValue} av ${expected.size} områden har värde`);
        else if (share < 0.95) warnings.push(`${expected.size - withValue} av ${expected.size} områden saknar värde`);
      }
      if (nums.length && nums.every((v) => v === 0)) errors.push("Alla värden är 0, troligen fel urval i källan");
      if (meta.unit === "procent") {
        const bad = nums.filter((v) => v < 0 || v > 100);
        if (bad.length) errors.push(`${bad.length} andelar ligger utanför 0–100`);
      }
      if (nums.some((v) => v < 0)) errors.push("Negativa värden");

      const status: ValidationStatus = errors.length ? "fel" : warnings.length ? "varning" : "ok";
      const prevEntry = prevDs?.periods.find((e) => e.period === p.period);
      const prevFile = this.previousFile(meta.id, p.period);
      const file: PeriodFile = PeriodFile.parse({
        datasetId: meta.id,
        period: p.period,
        geoLevel: meta.geoLevel,
        geoVersion: this.geo.geoVersion,
        values,
      });

      if (status === "fel") {
        lines.push(`- ❌ **${p.period}**: ${errors.join("; ")}${prevEntry ? " (tidigare version ligger kvar)" : " (publiceras inte)"}`);
        if (prevEntry && prevFile) entries.push({ entry: prevEntry, file: undefined });
        continue;
      }

      const sameContent = prevFile && hash(prevFile.values) === hash(values);
      let changeNote = "";
      if (!prevFile) changeNote = "ny period";
      else if (!sameContent) {
        const changed = Object.keys(values).filter((c) => prevFile.values[c] !== values[c]).length;
        changeNote = `${changed} värden ändrade mot publicerad version`;
      }
      if (changeNote) this.changes.push(`${meta.id} ${p.period}: ${changeNote}`);

      const entry: PeriodEntry = {
        period: p.period,
        fetchedAt: sameContent && prevEntry ? prevEntry.fetchedAt : this.now,
        ...(p.sourceUpdatedAt ? { sourceUpdatedAt: p.sourceUpdatedAt } : {}),
        ...(p.rawSha256 ? { rawSha256: p.rawSha256 } : {}),
        geoVersion: this.geo.geoVersion,
        ...(p.sourceGeoVersion ? { sourceGeoVersion: p.sourceGeoVersion } : {}),
        coverage: { expected: expectedCount, withValue },
        validation: { status, warnings, errors: [] },
      };
      // Behåll tidigare sha256 och källdatum om innehållet är oförändrat, så att
      // manifestet inte ändras i onödan.
      if (sameContent && prevEntry) {
        if (prevEntry.rawSha256) entry.rawSha256 = prevEntry.rawSha256;
        if (prevEntry.sourceUpdatedAt) entry.sourceUpdatedAt = prevEntry.sourceUpdatedAt;
      }
      entries.push({ entry, file });
      const icon = status === "ok" ? "✅" : "⚠️";
      lines.push(
        `- ${icon} **${p.period}**: ${withValue}/${expectedCount} med värde${p.sourceGeoVersion ? `, omräknad från ${p.sourceGeoVersion}` : ""}${changeNote ? ` · ${changeNote}` : ""}${warnings.length ? `\n${warnings.map((w) => `  - ${w}`).join("\n")}` : ""}`,
      );
    }

    this.report.push(`### ${meta.title} (\`${meta.id}\`)\n\nKälla: ${source.label}\n\n${lines.join("\n")}\n`);
    if (!entries.length) return;

    // Skriv filer: ta bort perioder som inte längre finns.
    const dir = join(this.outDir, meta.id);
    mkdirSync(dir, { recursive: true });
    const keep = new Set(entries.map((e) => `${e.entry.period}.json`));
    for (const f of readdirSync(dir)) if (!keep.has(f)) rmSync(join(dir, f));
    for (const { entry, file } of entries) if (file) writeFileSync(join(dir, `${entry.period}.json`), JSON.stringify(file));

    const periods = entries.map((e) => e.entry);
    this.datasets.push(
      ManifestDataset.parse({
        ...meta,
        source,
        periods,
        latestPeriod: periods.at(-1)!.period,
        ...(input.expectedNext ? { expectedNext: input.expectedNext } : {}),
      }),
    );
  }

  /** Skriver manifest.json och returnerar rapporten som markdown. */
  finish(order: string[]): { report: string; changed: boolean; hasErrors: boolean } {
    // Ta bort dataset som inte längre finns.
    const ids = new Set(this.datasets.map((d) => d.id));
    for (const f of readdirSync(this.outDir, { withFileTypes: true }))
      if (f.isDirectory() && !ids.has(f.name)) rmSync(join(this.outDir, f.name), { recursive: true });

    const datasets = [...this.datasets].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    const prevGenerated = this.previous?.generatedAt;
    const manifestBody = { containsTestData: false, datasets };
    const unchanged = this.previous && hash({ containsTestData: false, datasets: this.previous.datasets }) === hash(manifestBody);
    const manifest = Manifest.parse({ generatedAt: unchanged && prevGenerated ? prevGenerated : this.now, ...manifestBody });
    writeFileSync(join(this.outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

    const hasErrors = this.report.some((r) => r.includes("❌"));
    const report = [
      `## Kontrollrapport för datan`,
      ``,
      `Körning ${this.now}. ${datasets.length} dataset, ${datasets.reduce((a, d) => a + d.periods.length, 0)} perioder.`,
      ``,
      this.changes.length ? `**Ändringar mot publicerad data:**\n\n${summarize(this.changes).map((c) => `- ${c}`).join("\n")}` : "Inga ändringar mot publicerad data.",
      ``,
      `Symboler: ✅ godkänd, ⚠️ godkänd med varningar, ❌ fel (publiceras inte).`,
      ``,
      ...this.report,
    ].join("\n");
    return { report, changed: !unchanged, hasErrors };
  }
}

/** Slår ihop "id period: ny period" till en rad per dataset. */
function summarize(changes: string[]): string[] {
  const out = new Map<string, string[]>();
  for (const c of changes) {
    const [, id, rest] = c.match(/^(\S+) (.*)$/)!;
    (out.get(id) ?? out.set(id, []).get(id)!).push(rest);
  }
  return [...out].map(([id, xs]) => `\`${id}\`: ${xs.join("; ")}`);
}
