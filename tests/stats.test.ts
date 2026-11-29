import { describe, expect, it } from "vitest";
import { classOf, formatPeriod, formatValue, median, quantileBreaks } from "@/lib/data/stats";

describe("statistik", () => {
  it("median hanterar jämnt och udda antal och tom lista", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it("kvantilgränser delar värdena i ungefär lika stora klasser", () => {
    const xs = Array.from({ length: 100 }, (_, i) => i);
    const b = quantileBreaks(xs, 5);
    expect(b).toEqual([20, 40, 60, 80]);
    expect(classOf(0, b)).toBe(0);
    expect(classOf(20, b)).toBe(1);
    expect(classOf(99, b)).toBe(4);
  });

  it("kvantilgränser blir färre när många värden är lika", () => {
    expect(quantileBreaks([0, 0, 0, 0, 0, 0, 0, 0, 5, 10], 5)).toEqual([5]);
  });
});

describe("formattering", () => {
  it("visar saknade värden som text, aldrig som 0", () => {
    expect(formatValue(null, "procent")).toBe("uppgift saknas");
    expect(formatValue(undefined, "antal")).toBe("uppgift saknas");
  });
  it("använder svenska decimaltecken", () => {
    expect(formatValue(12.34, "procent")).toBe("12,3 %");
  });
  it("visar perioder läsbart", () => {
    expect(formatPeriod("2026K3")).toBe("2026 kv 3");
    expect(formatPeriod("2026-02")).toBe("februari 2026");
    expect(formatPeriod("2024")).toBe("2024");
  });
});
