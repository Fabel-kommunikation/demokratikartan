/** Rena hjälpfunktioner för statistik och formattering. Testas i tests/stats.test.ts. */

export function numericValues(values: Iterable<number | string | null | undefined>): number[] {
  const out: number[] = [];
  for (const v of values) if (typeof v === "number" && Number.isFinite(v)) out.push(v);
  return out;
}

export function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Klassgränser för färgskalan: kvantiler så att varje klass har ungefär lika
 * många områden. Returnerar n-1 gränser. Dubbletter tas bort, så färre klasser
 * kan bli resultatet när många områden har samma värde.
 */
export function quantileBreaks(xs: number[], n = 5): number[] {
  if (xs.length === 0) return [];
  const s = [...xs].sort((a, b) => a - b);
  const breaks: number[] = [];
  for (let i = 1; i < n; i++) {
    const v = s[Math.min(s.length - 1, Math.floor((i * s.length) / n))];
    if (breaks.at(-1) !== v) breaks.push(v);
  }
  return breaks.filter((b) => b > s[0]);
}

/** Vilken klass (0..breaks.length) ett värde hamnar i. */
export function classOf(value: number, breaks: number[]): number {
  let i = 0;
  while (i < breaks.length && value >= breaks[i]) i++;
  return i;
}

const nf1 = new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat("sv-SE", { maximumFractionDigits: 0 });

export type Unit = "procent" | "antal" | "per100inv" | "index" | "kategori";

export function formatValue(v: number | string | null | undefined, unit: Unit): string {
  if (v === null || v === undefined) return "uppgift saknas";
  if (typeof v === "string") return v;
  switch (unit) {
    case "procent":
      return `${nf1.format(v)} %`;
    case "antal":
      return nf0.format(v);
    case "per100inv":
      return `${nf1.format(v)} per 100 inv.`;
    default:
      return nf1.format(v);
  }
}

/** Visningsnamn för en period, t.ex. "2026K3" -> "2026 kv 3". */
export function formatPeriod(p: string): string {
  const q = p.match(/^(\d{4})K([1-4])$/);
  if (q) return `${q[1]} kv ${q[2]}`;
  const m = p.match(/^(\d{4})-(\d{2})$/);
  if (m) {
    const months = ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"];
    return `${months[Number(m[2]) - 1]} ${m[1]}`;
  }
  if (p === "okand") return "okänt år";
  return p;
}
