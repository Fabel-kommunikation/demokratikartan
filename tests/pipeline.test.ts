/** Enhetstester för pipelinens byggstenar. Inga nätanrop. */
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseJsonStat, regionCode } from "@/pipeline/lib/pxweb";
import { loadKey, translateCategories, translateCounts, translateRates, type KeyRow } from "@/pipeline/lib/regso-key";
import { ipf } from "@/pipeline/lib/ipf";
import { Publisher } from "@/pipeline/lib/publish";
import { Manifest } from "@/lib/data/schema";
import { loadVdKey, skattaValdeltagande, uppsamlingsfaktor, type VdKeyRow } from "@/pipeline/lib/valskattning";

describe("json-stat2", () => {
  const j = {
    label: "t",
    updated: "2026-01-01T00:00:00Z",
    id: ["Region", "Tid"],
    size: [2, 2],
    dimension: {
      Region: { label: "region", category: { index: { "0114R001": 0, "0114R001_RegSO2025": 1 } } },
      Tid: { label: "år", category: { index: { "2023": 0, "2024": 1 } } },
    },
    value: [10, null, 0, 12],
    status: { "1": ".." },
  };
  it("ger en rad per cell i rätt ordning, och statuskoder blir null", () => {
    expect(parseJsonStat(j)).toEqual([
      { keys: { Region: "0114R001", Tid: "2023" }, value: 10 },
      { keys: { Region: "0114R001", Tid: "2024" }, value: null },
      { keys: { Region: "0114R001_RegSO2025", Tid: "2023" }, value: 0 },
      { keys: { Region: "0114R001_RegSO2025", Tid: "2024" }, value: 12 },
    ]);
  });
  it("känner igen regionkoder", () => {
    expect(regionCode.isRegso2025("0114R001_RegSO2025")).toBe(true);
    expect(regionCode.isRegso2020("0114R001")).toBe(true);
    expect(regionCode.isDeso2025("0114C1010_DeSO2025")).toBe(true);
    expect(regionCode.strip("0114R001_RegSO2025")).toBe("0114R001");
  });
});

describe("RegSO-nyckeln", () => {
  // A delas: 75 % till A, 25 % till C. B går helt till B. C får också allt från D.
  const key: KeyRow[] = [
    { from: "A", to: "A", people: 750, shareOfFrom: 0.75, shareOfTo: 1 },
    { from: "A", to: "C", people: 250, shareOfFrom: 0.25, shareOfTo: 0.2 },
    { from: "B", to: "B", people: 500, shareOfFrom: 1, shareOfTo: 1 },
    { from: "D", to: "C", people: 1000, shareOfFrom: 1, shareOfTo: 0.8 },
  ];
  it("fördelar antal efter befolkningsandel", () => {
    expect(translateCounts(key, { A: 100, B: 50, D: 10 })).toEqual({ A: 75, C: 35, B: 50 });
  });
  it("viktar andelar med befolkning", () => {
    expect(translateRates(key, { A: 80, B: 50, D: 60 })).toEqual({ A: 80, C: 64, B: 50 });
  });
  it("ger null när för lite av målområdet har värde", () => {
    expect(translateRates(key, { A: 80, B: 50, D: null }).C).toBeNull();
  });
  it("kategorier följer majoriteten", () => {
    const r = translateCategories(key, { A: "x", D: "y" });
    expect(r.values).toEqual({ A: "x", C: "y", B: null });
    expect(r.mixed.map((m) => m.code)).toEqual(["C"]);
  });

  it("den publicerade nyckeln är komplett och konsekvent", () => {
    const k = loadKey();
    const areas: { code: string }[] = JSON.parse(readFileSync("public/data/geo/omraden.json", "utf8")).areas;
    const to = new Set(k.map((r) => r.to));
    for (const a of areas) expect(to.has(a.code), a.code).toBe(true);
    // Andelarna ska summera till cirka 1 åt båda hållen.
    const sum = (f: (r: KeyRow) => string, g: (r: KeyRow) => number) => {
      const m = new Map<string, number>();
      for (const r of k) m.set(f(r), (m.get(f(r)) ?? 0) + g(r));
      return [...m.values()];
    };
    for (const s of sum((r) => r.from, (r) => r.shareOfFrom)) expect(Math.abs(s - 1)).toBeLessThan(0.01);
    for (const s of sum((r) => r.to, (r) => r.shareOfTo)) expect(Math.abs(s - 1)).toBeLessThan(0.01);
  });
});

describe("IPF", () => {
  it("anpassar till båda marginalerna", () => {
    const r = ipf(
      [
        { row: "a", col: "x", seed: 1 },
        { row: "a", col: "y", seed: 1 },
        { row: "b", col: "y", seed: 1 },
      ],
      new Map([["a", 10], ["b", 5]]),
      new Map([["x", 4], ["y", 11]]),
    );
    expect(r.weights.map((w) => Math.round(w * 100) / 100)).toEqual([4, 6, 5]);
  });
});

describe("publicering", () => {
  const geo = { RegSO: new Set(["A", "B"]), kommun: new Set(["0114"]), geoVersion: "2025_v2" };
  const meta = { id: "x_regso", title: "X", definition: "x", unit: "procent" as const, geoLevel: "RegSO" as const, cadence: "ar" as const, group: "G" };
  const source = { type: "scb-api" as const, label: "SCB" };

  it("stoppar perioder med fel och behåller giltiga", () => {
    const dir = mkdtempSync(join(tmpdir(), "pub-"));
    const pub = new Publisher(dir, geo);
    pub.add({ meta, source, periods: [{ period: "2023", values: { A: 50, B: 140 } }, { period: "2024", values: { A: 50, B: 40, Z: 1 } }] });
    const { report, hasErrors } = pub.finish(["x_regso"]);
    const m = Manifest.parse(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")));
    expect(hasErrors).toBe(true);
    expect(m.datasets[0].periods.map((p) => p.period)).toEqual(["2024"]);
    expect(m.datasets[0].periods[0].validation.warnings[0]).toMatch(/okända områdeskoder/);
    expect(report).toMatch(/utanför 0–100/);
  });

  it("ändrar inte inläsningstiden när innehållet är oförändrat", async () => {
    const dir = mkdtempSync(join(tmpdir(), "pub-"));
    const run = () => {
      const pub = new Publisher(dir, geo);
      pub.add({ meta, source, periods: [{ period: "2024", values: { A: 50, B: 40 } }] });
      return pub.finish(["x_regso"]);
    };
    run();
    const first = readFileSync(join(dir, "manifest.json"), "utf8");
    await new Promise((r) => setTimeout(r, 5));
    const second = run();
    expect(second.changed).toBe(false);
    expect(readFileSync(join(dir, "manifest.json"), "utf8")).toBe(first);
  });
});

describe("valskattning från valdistrikt", () => {
  const rows = [
    { vd: "01140101", kommun: "0114", roster: 800, rostberattigade: 1000 },
    { vd: "01140102", kommun: "0114", roster: 600, rostberattigade: 1000 },
    { vd: "011400", kommun: "0114", roster: 140, rostberattigade: 0 }, // uppsamlingsdistrikt
  ];
  const key: VdKeyRow[] = [
    { vd: "01140101", regso: "0114R001", rostberattigade: 1000, andelAvVd: 1, andelAvRegso: 0.8 },
    { vd: "01140102", regso: "0114R001", rostberattigade: 250, andelAvVd: 0.25, andelAvRegso: 0.2 },
    { vd: "01140102", regso: "0114R002", rostberattigade: 750, andelAvVd: 0.75, andelAvRegso: 1 },
  ];
  it("fördelar uppsamlingsdistriktets röster på kommunens valdistrikt", () => {
    const f = uppsamlingsfaktor(rows);
    expect(f.get("01140101")).toBeCloseTo(1.1);
    expect(f.get("01140102")).toBeCloseTo(1.1);
  });
  it("viktar valdistriktens valdeltagande efter var de röstberättigade bor", () => {
    const s = skattaValdeltagande(key, rows, { uppsamling: "ignorera" });
    // (800 + 0,25 × 600) / (1000 + 250) = 76 %
    expect(s.values["0114R001"]).toBe(76);
    expect(s.values["0114R002"]).toBe(60);
    // Kommunens totala valdeltagande bevaras när uppsamlingsrösterna fördelas: 1540 / 2000 = 77 %
    const t = skattaValdeltagande(key, rows);
    const votes = (t.values["0114R001"]! * 1250 + t.values["0114R002"]! * 750) / 2000;
    expect(votes).toBeCloseTo(77, 1);
  });
  it("rapporterar valdistrikt som saknas", () => {
    const s = skattaValdeltagande(key, [...rows, { vd: "01140103", kommun: "0114", roster: 1, rostberattigade: 2 }]);
    expect(s.saknasINyckel).toEqual(["01140103"]);
  });
  for (const file of ["data/nycklar/valdistrikt2026_regso2025.csv", "data/nycklar/valdistrikt2022_regso2020.csv"]) {
    it(`${file}: varje valdistrikts andelar summerar till 1`, () => {
      const sum = new Map<string, number>();
      for (const k of loadVdKey(file)) sum.set(k.vd, (sum.get(k.vd) ?? 0) + k.andelAvVd);
      expect(sum.size).toBeGreaterThan(6000);
      for (const [vd, s] of sum) expect(s, vd).toBeGreaterThan(0.99);
      for (const [vd, s] of sum) expect(s, vd).toBeLessThan(1.01);
    });
  }
});
