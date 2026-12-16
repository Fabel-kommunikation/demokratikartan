/**
 * Skattning av valdeltagande per RegSO från valdeltagandet per valdistrikt.
 *
 * Nyckeln (data/nycklar/valdistrikt<år>_regso<år>.csv) anger hur stor del av
 * varje valdistrikts röstberättigade som bor i varje RegSO. Den byggs av
 * pipeline/geo/build-valdistrikt-key.ts, se docs/valskattning.md.
 *
 * Ett RegSO-områdes valdeltagande blir ett viktat medelvärde av valdeltagandet
 * i de valdistrikt som överlappar det:
 *
 *   röster(RegSO)          = Σ andel(vd → RegSO) × röster(vd) × f(vd)
 *   röstberättigade(RegSO) = Σ andel(vd → RegSO) × röstberättigade(vd)
 *
 * f(vd) fördelar rösterna i uppsamlingsdistrikten (sent inkomna förtidsröster
 * m.m. som inte kan knytas till ett valdistrikt). Utan den blir valdeltagandet
 * för lågt, med upp till flera procentenheter i vissa kommuner. Rösterna
 * fördelas i proportion till rösterna i kommunens valdistrikt.
 */
import { readFileSync } from "node:fs";
import type { DistriktRad } from "./valmyndigheten";

export type VdKeyRow = { vd: string; regso: string; rostberattigade: number; andelAvVd: number; andelAvRegso: number };

export function loadVdKey(file: string): VdKeyRow[] {
  return readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .slice(1)
    .map((l) => {
      const [vd, regso, n, a, b] = l.split(",");
      return { vd, regso, rostberattigade: Number(n), andelAvVd: Number(a), andelAvRegso: Number(b) };
    });
}

export type Uppsamling = "fordela" | "ignorera";

/**
 * Faktor per valdistrikt som fördelar uppsamlingsdistriktens röster på
 * kommunens valdistrikt i proportion till deras röster. Uppsamlingsdistriktens
 * koder (kommun + två siffror) följer inte valdistriktens nummerserier i alla
 * kommuner (t.ex. Stockholm), så fördelningen görs per kommun.
 */
export function uppsamlingsfaktor(rows: DistriktRad[]): Map<string, number> {
  const extra = new Map<string, number>();
  const base = new Map<string, number>();
  for (const r of rows) {
    const m = r.rostberattigade === 0 ? extra : base;
    m.set(r.kommun, (m.get(r.kommun) ?? 0) + r.roster);
  }
  const f = new Map<string, number>();
  for (const r of rows) {
    if (r.rostberattigade === 0) continue;
    const b = base.get(r.kommun) ?? 0;
    f.set(r.vd, b > 0 ? 1 + (extra.get(r.kommun) ?? 0) / b : 1);
  }
  return f;
}

export type Skattning = {
  /** Valdeltagande i procent, en decimal. */
  values: Record<string, number | null>;
  /** Skattade röstberättigade per RegSO (för kontroll). */
  rostberattigade: Record<string, number>;
  /** Valdistrikt i nyckeln som saknas i valdeltagandefilen, och tvärtom. */
  saknasIValdata: string[];
  saknasINyckel: string[];
};

export function skattaValdeltagande(key: VdKeyRow[], rows: DistriktRad[], { uppsamling = "fordela" as Uppsamling } = {}): Skattning {
  const byVd = new Map(rows.filter((r) => r.rostberattigade > 0).map((r) => [r.vd, r]));
  const f = uppsamling === "fordela" ? uppsamlingsfaktor(rows) : new Map<string, number>();
  const votes = new Map<string, number>();
  const elect = new Map<string, number>();
  const missing = new Set<string>();
  for (const k of key) {
    const r = byVd.get(k.vd);
    if (!r) {
      missing.add(k.vd);
      continue;
    }
    votes.set(k.regso, (votes.get(k.regso) ?? 0) + k.andelAvVd * r.roster * (f.get(k.vd) ?? 1));
    elect.set(k.regso, (elect.get(k.regso) ?? 0) + k.andelAvVd * r.rostberattigade);
  }
  const values: Record<string, number | null> = {};
  for (const [c, e] of elect) values[c] = e > 0 ? Math.round((votes.get(c)! / e) * 1000) / 10 : null;
  const inKey = new Set(key.map((k) => k.vd));
  return {
    values,
    rostberattigade: Object.fromEntries([...elect].map(([c, e]) => [c, Math.round(e)])),
    saknasIValdata: [...missing].sort(),
    saknasINyckel: [...byVd.keys()].filter((v) => !inKey.has(v)).sort(),
  };
}
