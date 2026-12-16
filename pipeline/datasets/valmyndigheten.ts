/**
 * Skattat valdeltagande per RegSO från Valmyndighetens valdeltagande per
 * valdistrikt. Tillfälligt: SCB publicerar valdeltagandet 2026 per RegSO
 * först om några år. Metod och uppmätt fel: docs/valskattning.md.
 *
 * Bara valdeltagande, aldrig partiresultat.
 */
import { translateRates, type KeyRow } from "../lib/regso-key";
import { RADATA_PAGE, valdeltagandePerDistrikt, type ValAr, type Valtyp } from "../lib/valmyndigheten";
import { loadVdKey, skattaValdeltagande } from "../lib/valskattning";
import { VALKONFIG } from "../geo/build-valdistrikt-key";
import type { DatasetInput, PeriodInput } from "../lib/publish";

const TYPER: { id: Valtyp; titel: string }[] = [
  { id: "riksdag", titel: "riksdagsvalet" },
  { id: "region", titel: "regionvalet" },
  { id: "kommun", titel: "kommunvalet" },
];

/**
 * Uppmätt fel när metoden testas på riksdagsvalet 2022 mot SCB:s siffror
 * (npm run val:validera). Uppdateras om metoden ändras.
 */
export const UPPMATT_FEL: Record<Valtyp, { median: string; p90: string }> = {
  riksdag: { median: "1,3", p90: "3,8" },
  region: { median: "0,9", p90: "3,2" },
  kommun: { median: "0,9", p90: "3,2" },
};

async function period(year: ValAr, typ: Valtyp, regsoKey: KeyRow[]): Promise<PeriodInput> {
  const cfg = VALKONFIG[year];
  const val = await valdeltagandePerDistrikt(year, typ);
  const s = skattaValdeltagande(loadVdKey(cfg.keyFile), val.rows);
  // Gotland har inget regionval (kommunen sköter regionens uppgifter).
  if (typ === "region") s.saknasIValdata = s.saknasIValdata.filter((v) => !v.startsWith("0980"));
  const warnings: string[] = [];
  if (s.saknasINyckel.length)
    warnings.push(`${s.saknasINyckel.length} valdistrikt i valdatan saknas i nyckeln och räknas inte: ${s.saknasINyckel.slice(0, 10).join(", ")}`);
  if (s.saknasIValdata.length)
    warnings.push(`${s.saknasIValdata.length} valdistrikt i nyckeln saknas i valdatan: ${s.saknasIValdata.slice(0, 10).join(", ")}`);
  // Ett viktat medelvärde av distrikt kan i undantagsfall gå över 100 % när
  // uppsamlingsdistriktens röster fördelas. Sådana värden kapas och noteras.
  const over = Object.entries(s.values).filter(([, v]) => typeof v === "number" && v > 100);
  for (const [c] of over) s.values[c] = 100;
  if (over.length) warnings.push(`${over.length} områden fick över 100 % och sattes till 100: ${over.map(([c]) => c).join(", ")}`);
  const translated = cfg.regso === "RegSO 2020";
  return {
    period: year,
    values: translated ? translateRates(regsoKey, s.values, 1) : s.values,
    rawSha256: val.sha256,
    ...(translated ? { sourceGeoVersion: "RegSO 2020" } : {}),
    warnings,
  };
}

export async function valdeltagandeSkattning(regsoKey: KeyRow[]): Promise<DatasetInput[]> {
  const out: DatasetInput[] = [];
  for (const t of TYPER) {
    const periods = [await period("2022", t.id, regsoKey), await period("2026", t.id, regsoKey)];
    out.push({
      meta: {
        id: `valdeltagande_${t.id}_regso_skattning`,
        title: `Valdeltagande i ${t.titel}, uppskattning`,
        definition:
          `Tillfällig uppskattning i väntan på SCB. Valmyndighetens slutliga valdeltagande per valdistrikt har fördelats på RegSO efter var de röstberättigade bor. ` +
          `När metoden testades på 2022 års val avvek den i hälften av områdena högst ${UPPMATT_FEL[t.id].median} procentenheter från SCB:s siffror och i nio av tio områden högst ${UPPMATT_FEL[t.id].p90}. ` +
          (t.id === "riksdag"
            ? "Här räknas utlandssvenskar med, som i den officiella valstatistiken. Därför ligger uppskattningen i genomsnitt 1,2 procentenheter lägre än SCB:s mått, som bara räknar folkbokförda. Jämför 2026 med 2022 i det här måttet."
            : "Jämför helst 2026 med 2022 i det här måttet, eftersom båda åren är räknade på samma sätt."),
        unit: "procent",
        geoLevel: "RegSO",
        cadence: "val",
        group: "Demokrati",
        provisional: "Tillfällig uppskattning från valdistrikt. Ersätts när SCB publicerar valdeltagandet 2026 per RegSO.",
      },
      source: {
        type: "valmyndigheten",
        label: "Valmyndigheten, slutligt valdeltagande och gränser per valdistrikt (bearbetat)",
        url: RADATA_PAGE["2026"],
      },
      periods,
    });
  }
  return out;
}
