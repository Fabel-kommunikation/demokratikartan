/**
 * Kontrollerar den publicerade datan i public/data mot geometrin.
 * Dessa tester körs på allt som publiceras, oavsett om det kommer från
 * testdata eller från pipelinen.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Manifest, PeriodFile } from "@/lib/data/schema";

const root = join(__dirname, "../public/data");
const manifest = Manifest.parse(JSON.parse(readFileSync(join(root, "published/manifest.json"), "utf8")));
const areas: { code: string; kommunCode: string }[] = JSON.parse(readFileSync(join(root, "geo/omraden.json"), "utf8")).areas;
const regso = new Set(areas.map((a) => a.code));
const kommuner = new Set(areas.map((a) => a.kommunCode));
const topo = JSON.parse(readFileSync(join(root, "geo/regso.topo.json"), "utf8"));

const load = (id: string, period: string) =>
  PeriodFile.parse(JSON.parse(readFileSync(join(root, "published", id, `${period}.json`), "utf8")));

describe("geometri", () => {
  it("har samma områden som områdeslistan", () => {
    const codes = new Set<string>(topo.objects.regso.geometries.map((g: { properties: { code: string } }) => g.properties.code));
    expect(codes.size).toBe(regso.size);
    for (const c of regso) expect(codes.has(c)).toBe(true);
  });
});

describe("manifest", () => {
  it("innehåller ingen testdata", () => {
    expect(manifest.containsTestData).toBe(false);
    for (const d of manifest.datasets) expect(d.source.type).not.toBe("legacy-export");
  });

  it("all data ligger på samma indelning som geometrin", () => {
    const geoVersion = JSON.parse(readFileSync(join(root, "geo/omraden.json"), "utf8")).geoVersion;
    for (const d of manifest.datasets) for (const p of d.periods) expect(p.geoVersion).toBe(geoVersion);
  });

  it("visar bara valdeltagande, aldrig valresultat", () => {
    for (const d of manifest.datasets.filter((d) => d.group === "Demokrati")) expect(d.id).toMatch(/^valdeltagande_/);
  });

  it("uppskattningar är märkta som tillfälliga", () => {
    for (const d of manifest.datasets.filter((d) => d.id.endsWith("_skattning"))) expect(d.provisional, d.id).toBeTruthy();
  });

  it("inga publicerade perioder har fel", () => {
    for (const d of manifest.datasets) for (const p of d.periods) expect(p.validation.status, `${d.id} ${p.period}`).not.toBe("fel");
  });

  it("varje period i manifestet har en fil, och inga filer saknas i manifestet", () => {
    for (const d of manifest.datasets) {
      const files = readdirSync(join(root, "published", d.id)).map((f) => f.replace(/\.json$/, "")).sort();
      expect(files).toEqual(d.periods.map((p) => p.period).sort());
      expect(d.periods.map((p) => p.period)).toContain(d.latestPeriod);
    }
  });
});

for (const d of manifest.datasets) {
  describe(`dataset ${d.id}`, () => {
    for (const p of d.periods) {
      const file = load(d.id, p.period);
      const expectedCodes = d.geoLevel === "RegSO" ? regso : kommuner;

      it(`${p.period}: bara kända områdeskoder (${d.geoLevel})`, () => {
        const unknown = Object.keys(file.values).filter((c) => !expectedCodes.has(c));
        expect(unknown).toEqual([]);
      });

      if (d.unit !== "kategori") {
        it(`${p.period}: minst 95 % av områdena har värde`, () => {
          expect(p.coverage.withValue / p.coverage.expected).toBeGreaterThanOrEqual(0.95);
        });
      }

      it(`${p.period}: täckningen i manifestet stämmer med filen`, () => {
        const withValue = Object.values(file.values).filter((v) => v !== null).length;
        expect(withValue).toBe(p.coverage.withValue);
      });

      if (d.unit === "procent") {
        it(`${p.period}: andelar ligger mellan 0 och 100`, () => {
          const bad = Object.entries(file.values).filter(([, v]) => typeof v === "number" && (v < 0 || v > 100));
          expect(bad).toEqual([]);
        });
      }
      if (d.unit === "kategori" && d.categories) {
        it(`${p.period}: bara tillåtna kategorier`, () => {
          const bad = Object.values(file.values).filter((v) => v !== null && !(String(v) in d.categories!));
          expect(bad).toEqual([]);
        });
      }
    }

    if (d.periods.length > 1) {
      it("två perioder är aldrig identiska (fångar kopierade filer)", () => {
        const seen = new Map<string, string>();
        for (const p of d.periods) {
          const key = JSON.stringify(load(d.id, p.period).values);
          expect(seen.get(key), `${p.period} är identisk med ${seen.get(key)}`).toBeUndefined();
          seen.set(key, p.period);
        }
      });
    }
  });
}

describe("utanförskapsområden", () => {
  it("är 179 och alla finns i geometrin", () => {
    const f = load("utanforskap_regso", "2026-02");
    const codes = Object.keys(f.values);
    expect(codes).toHaveLength(179);
    for (const c of codes) expect(regso.has(c)).toBe(true);
  });
});
