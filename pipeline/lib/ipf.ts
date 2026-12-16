/**
 * Iterativ proportionell anpassning (IPF) för en gles tabell.
 * Justerar cellernas vikter tills rad- och kolumnsummorna stämmer med de
 * givna marginalerna. Startvärdet (seed) styr fördelningen när marginalerna
 * inte räcker för att bestämma den.
 */
export type Cell = { row: string; col: string; seed: number };

export function ipf(
  cells: Cell[],
  rowTotals: Map<string, number>,
  colTotals: Map<string, number>,
  { maxIterations = 500, tolerance = 0.01 } = {},
) {
  const w = cells.map((c) => c.seed);
  let maxError = Infinity;
  let it = 0;
  for (; it < maxIterations && maxError > tolerance; it++) {
    for (const [totals, key] of [
      [rowTotals, "row"],
      [colTotals, "col"],
    ] as const) {
      const sums = new Map<string, number>();
      cells.forEach((c, i) => sums.set(c[key], (sums.get(c[key]) ?? 0) + w[i]));
      cells.forEach((c, i) => {
        const s = sums.get(c[key])!;
        const t = totals.get(c[key]) ?? 0;
        w[i] = s > 0 ? (w[i] * t) / s : 0;
      });
    }
    // Efter kolumnsteget stämmer kolumnerna exakt; mät felet på raderna.
    const sums = new Map<string, number>();
    cells.forEach((c, i) => sums.set(c.row, (sums.get(c.row) ?? 0) + w[i]));
    maxError = 0;
    for (const [r, s] of sums) maxError = Math.max(maxError, Math.abs(s - (rowTotals.get(r) ?? 0)));
  }
  return { weights: w, iterations: it, maxError };
}
