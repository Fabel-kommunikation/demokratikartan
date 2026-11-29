/**
 * Översätter värden från RegSO 2020 till RegSO 2025 med nyckeln i
 * data/nycklar/regso2020_regso2025.csv (se docs/regso-nyckel.md).
 *
 * - Antal (t.ex. arbetslösa) fördelas efter andelen av RegSO 2020-områdets
 *   befolkning som hamnar i varje RegSO 2025-område.
 * - Andelar (t.ex. valdeltagande) blir ett befolkningsviktat medelvärde.
 * - Kategorier följer den kategori som har störst befolkningsandel.
 * Ett RegSO 2025-område får bara ett värde om minst MIN_COVERAGE av dess
 * befolkning kommer från områden med värde. Annars blir det null.
 */
import { readFileSync } from "node:fs";

export type KeyRow = { from: string; to: string; people: number; shareOfFrom: number; shareOfTo: number };
export const KEY_FILE = "data/nycklar/regso2020_regso2025.csv";
export const MIN_COVERAGE = 0.9;

export function loadKey(file = KEY_FILE): KeyRow[] {
  return readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .slice(1)
    .map((l) => {
      const [from, to, people, a, b] = l.split(",");
      return { from, to, people: Number(people), shareOfFrom: Number(a), shareOfTo: Number(b) };
    });
}

type Num = Record<string, number | null>;

/** Antal: summa av källvärde × andel av källområdet. */
export function translateCounts(key: KeyRow[], values: Num): Num {
  const sum = new Map<string, number>();
  const covered = new Map<string, number>();
  const total = new Map<string, number>();
  for (const k of key) {
    total.set(k.to, (total.get(k.to) ?? 0) + k.shareOfTo);
    const v = values[k.from];
    if (v === null || v === undefined) continue;
    sum.set(k.to, (sum.get(k.to) ?? 0) + v * k.shareOfFrom);
    covered.set(k.to, (covered.get(k.to) ?? 0) + k.shareOfTo);
  }
  const out: Num = {};
  for (const to of total.keys()) {
    out[to] = (covered.get(to) ?? 0) >= MIN_COVERAGE ? round(sum.get(to)!, 1) : null;
  }
  return out;
}

/** Andelar och index: befolkningsviktat medelvärde av källområdena. */
export function translateRates(key: KeyRow[], values: Num, decimals = 1): Num {
  const num = new Map<string, number>();
  const den = new Map<string, number>();
  const total = new Map<string, number>();
  for (const k of key) {
    total.set(k.to, (total.get(k.to) ?? 0) + k.people);
    const v = values[k.from];
    if (v === null || v === undefined) continue;
    num.set(k.to, (num.get(k.to) ?? 0) + v * k.people);
    den.set(k.to, (den.get(k.to) ?? 0) + k.people);
  }
  const out: Num = {};
  for (const [to, t] of total) {
    const d = den.get(to) ?? 0;
    out[to] = t > 0 && d / t >= MIN_COVERAGE ? round(num.get(to)! / d, decimals) : null;
  }
  return out;
}

/** Kategorier: den kategori som flest invånare i målområdet kommer från. */
export function translateCategories(key: KeyRow[], values: Record<string, string | null>) {
  const votes = new Map<string, Map<string | null, number>>();
  for (const k of key) {
    const v = values[k.from] ?? null;
    const m = votes.get(k.to) ?? votes.set(k.to, new Map()).get(k.to)!;
    m.set(v, (m.get(v) ?? 0) + k.people);
  }
  const out: Record<string, string | null> = {};
  const mixed: { code: string; winnerShare: number }[] = [];
  for (const [to, m] of votes) {
    const total = [...m.values()].reduce((a, b) => a + b, 0);
    const [winner, w] = [...m].sort((a, b) => b[1] - a[1])[0];
    out[to] = winner;
    if (total > 0 && w / total < 0.99) mixed.push({ code: to, winnerShare: w / total });
  }
  return { values: out, mixed };
}

const round = (x: number, d: number) => Math.round(x * 10 ** d) / 10 ** d;
