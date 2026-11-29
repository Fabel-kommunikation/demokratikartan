/**
 * Filer från Valmyndigheten (val.se): valdistriktens gränser och slutligt
 * valdeltagande per valdistrikt. Vi läser bara röster totalt och antal
 * röstberättigade per distrikt, aldrig partiresultat.
 *
 * Filerna sparas i .cache/val/ (ingår inte i repot).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import ExcelJS from "exceljs";
import { fetchWithRetry, sha256 } from "./http";

export const VAL_BASE = "https://www.val.se";
export const VAL_CACHE = resolve(".cache/val");
export const RADATA_PAGE: Record<ValAr, string> = {
  "2022": `${VAL_BASE}/valresultat-och-statistik/statistik-och-data/radata-fran-val-2002-2022`,
  "2026": `${VAL_BASE}/valresultat-och-statistik/statistik-och-data/radata-val-2026`,
};

export type ValAr = "2022" | "2026";
export type Valtyp = "riksdag" | "region" | "kommun";

/**
 * Filnamnen på Rådata-sidorna. Adressen (/download/18.…/…/filnamn) letas upp
 * på sidan vid varje körning, så att en ny version av filen hämtas automatiskt.
 */
const FILES: Record<ValAr, { gränser: RegExp[]; deltagande: Record<Valtyp, RegExp> }> = {
  "2026": {
    gränser: [/valdistrikt-riket-2026\.zip$/],
    deltagande: {
      riksdag: /roster-per-distrikt-slutligt-.*-riksdagsvalet-2026\.xlsx$/,
      region: /roster-per-distrikt-slutligt-.*-regionvalen-2026\.xlsx$/,
      kommun: /roster-per-distrikt-slutligt-.*-kommunvalen-2026\.xlsx$/,
    },
  },
  "2022": {
    gränser: [/valdistrikt-[a-z-]+-lan\.zip$/],
    deltagande: {
      riksdag: /roster-per-distrikt-slutligt-.*-riksdagsvalet-2022\.xlsx$/i,
      region: /roster-per-distrikt-slutligt-.*-regionval-2022\.xlsx$/i,
      kommun: /roster-per-distrikt-slutligt-.*-kommunval-2022\.xlsx$/i,
    },
  },
};

const pageLinks = new Map<ValAr, string[]>();
async function links(year: ValAr): Promise<string[]> {
  if (!pageLinks.has(year)) {
    const html = await (await fetchWithRetry(RADATA_PAGE[year])).text();
    pageLinks.set(year, [...new Set([...html.matchAll(/href="(\/download\/[^"]+)"/g)].map((m) => m[1]))]);
  }
  return pageLinks.get(year)!;
}

/** Laddar ner en fil (om den inte redan finns i cachen) och returnerar sökvägen och adressen. */
async function download(href: string): Promise<{ file: string; url: string }> {
  mkdirSync(VAL_CACHE, { recursive: true });
  const url = VAL_BASE + href;
  // Adressen innehåller ett versionsnummer, så samma namn i cachen betyder samma fil.
  const file = join(VAL_CACHE, href.split("/").slice(-2).join("-"));
  if (!existsSync(file)) {
    console.log(`Hämtar ${href.split("/").at(-1)} från val.se …`);
    const res = await fetchWithRetry(url);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return { file, url };
}

async function find(year: ValAr, pattern: RegExp) {
  const hits = (await links(year)).filter((l) => pattern.test(decodeURIComponent(l)));
  if (!hits.length) throw new Error(`Hittar ingen fil som matchar ${pattern} på ${RADATA_PAGE[year]}`);
  return hits;
}

/**
 * Valdistriktens gränser som en GeoJSON-fil i SWEREF 99 TM med fälten
 * `vd` (valdistriktskod, 8 siffror) och `vdnamn`.
 */
export async function valdistriktGeometry(year: ValAr): Promise<string> {
  const out = join(VAL_CACHE, `valdistrikt-${year}.geojson`);
  if (existsSync(out)) return out;
  const dir = join(VAL_CACHE, `valdistrikt-${year}`);
  mkdirSync(dir, { recursive: true });
  for (const p of FILES[year].gränser) {
    for (const href of await find(year, p)) {
      const { file } = await download(href);
      execFileSync("unzip", ["-oq", file, "-d", dir]);
    }
  }
  const inputs = readdirSync(dir).filter((f) => /\.(geo)?json$/.test(f)).map((f) => join(dir, f));
  // 2022: fälten Lkfv och Vdnamn, en fil per län. 2026: Valdistriktskod och Valdistriktsnamn.
  const expr =
    year === "2022"
      ? "vd=String(Lkfv).trim(), vdnamn=Vdnamn"
      : "vd=String(Valdistriktskod).trim(), vdnamn=Valdistriktsnamn";
  execFileSync(
    resolve("node_modules/.bin/mapshaper"),
    [
      "-i", ...inputs, "combine-files",
      "-merge-layers", "force",
      "-each", expr,
      "-filter-fields", "vd,vdnamn",
      "-proj", "init=EPSG:3006", "EPSG:3006",
      "-o", out, "format=geojson",
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
  return out;
}

/** Valdeltagande i ett valdistrikt. Uppsamlingsdistrikt har röstberättigade = 0. */
export type DistriktRad = { vd: string; kommun: string; roster: number; rostberattigade: number };

/**
 * Röster totalt (inklusive blanka och ogiltiga) och röstberättigade per
 * valdistrikt enligt den slutliga sammanräkningen. Inga partiresultat läses.
 */
export async function valdeltagandePerDistrikt(year: ValAr, typ: Valtyp): Promise<{ rows: DistriktRad[]; url: string; sha256: string }> {
  const [href] = await find(year, FILES[year].deltagande[typ]);
  const { file, url } = await download(href);
  const rows: DistriktRad[] = [];
  const text = (v: unknown) => String(v ?? "").trim();
  const num = (v: unknown) => (typeof v === "number" ? v : Number(text(v)));

  // Strömmande läsning: 2022 års fil har en rad per parti och distrikt (≈130 000 rader).
  const reader = new ExcelJS.stream.xlsx.WorkbookReader(file, { worksheets: "emit", sharedStrings: "cache", hyperlinks: "ignore", styles: "ignore" });
  for await (const ws of reader) {
    const name = (ws as unknown as { name: string }).name;
    // 2026: bladet Valdeltagande_distrikt, en rad per distrikt.
    // 2022: bladet roster_RD (eller motsvarande), raden där partikolumnen är "Valdeltagande".
    const wanted = year === "2026" ? name === "Valdeltagande_distrikt" : /^roster_/i.test(name);
    if (!wanted) continue;
    let header: string[] | undefined;
    for await (const row of ws) {
      const cells = (row.values as unknown[]).slice(1).map((v) => (v && typeof v === "object" && "result" in v ? (v as { result: unknown }).result : v));
      if (!header) {
        header = cells.map((c) => text(c).toLowerCase());
        continue;
      }
      const col = (re: RegExp) => header!.findIndex((h) => re.test(h));
      const iVd = col(/^valdistriktskod$/);
      const iKommun = col(/^kommunkod$/);
      const iRoster = col(/^röster$/);
      const iBer = col(/^röstberättigade$/);
      if (year === "2026") {
        rows.push({ vd: text(cells[iVd]), kommun: text(cells[iKommun]), roster: num(cells[iRoster]), rostberattigade: num(cells[iBer]) });
      } else {
        const iParti = col(/^parti$/);
        if (text(cells[iParti]) !== "Valdeltagande") continue;
        const vd = text(cells[iVd]);
        rows.push({ vd, kommun: vd.slice(0, 4), roster: num(cells[iRoster]), rostberattigade: num(cells[iBer]) });
      }
    }
  }
  if (rows.length < 5000) throw new Error(`Bara ${rows.length} valdistrikt i ${file}; har filens format ändrats?`);
  const bad = rows.filter((r) => !/^\d{6}(\d{2})?$/.test(r.vd) || !Number.isFinite(r.roster) || !Number.isFinite(r.rostberattigade));
  if (bad.length) throw new Error(`${bad.length} rader med okänt format i ${file}, t.ex. ${JSON.stringify(bad[0])}`);
  return { rows, url, sha256: sha256(readFileSync(file)) };
}
