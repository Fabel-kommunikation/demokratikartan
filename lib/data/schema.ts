/**
 * Gemensamt dataformat för pipeline, sajt och tester.
 *
 * Varje dataset är en tidsserie: en fil per period under
 * public/data/published/<datasetId>/<period>.json, och en post i manifest.json
 * som beskriver källa, hämtningstid, täckning och valideringsstatus.
 */
import { z } from "zod";

export const GeoLevel = z.enum(["RegSO", "DeSO", "kommun", "lan", "valdistrikt"]);
export type GeoLevel = z.infer<typeof GeoLevel>;

export const Cadence = z.enum(["manad", "kvartal", "ar", "val", "vid-behov"]);
export type Cadence = z.infer<typeof Cadence>;

/** Hur ett dataset ska visas och tolkas. Samma text visas på sajten. */
export const DatasetMeta = z.object({
  id: z.string().regex(/^[a-z0-9_]+$/),
  title: z.string().min(1),
  /** Kort definition i klartext, visas i sidopanelen. */
  definition: z.string().min(1),
  unit: z.enum(["procent", "antal", "per100inv", "index", "kategori"]),
  geoLevel: GeoLevel,
  cadence: Cadence,
  /** Grupp i menyn, t.ex. "Demokrati", "Socioekonomi", "Folkbildning". */
  group: z.string().min(1),
  /** För kategoridataset: tillåtna värden och deras etiketter. */
  categories: z.record(z.string(), z.string()).optional(),
  /** Satt för tillfälliga uppskattningar: kort förklaring som visas som märkning på sajten. */
  provisional: z.string().optional(),
});
export type DatasetMeta = z.infer<typeof DatasetMeta>;

export const SourceInfo = z.object({
  type: z.enum(["scb-api", "valmyndigheten", "partner-excel", "manuell-lista", "legacy-export"]),
  /** Namn på källan som det visas för användaren, t.ex. "SCB, tabell XYZ". */
  label: z.string().min(1),
  url: z.string().url().optional(),
  /** Partnerfiler: vem som levererat filen och filnamnet. */
  partner: z.string().optional(),
  file: z.string().optional(),
  /** SCB-tabell, t.ex. "TAB6574". */
  table: z.string().optional(),
});
export type SourceInfo = z.infer<typeof SourceInfo>;

export const ValidationStatus = z.enum(["ok", "varning", "fel", "testdata"]);
export type ValidationStatus = z.infer<typeof ValidationStatus>;

export const PeriodEntry = z.object({
  period: z.string().min(1),
  /** När vi hämtade eller läste in datan (ISO 8601). */
  fetchedAt: z.string().datetime(),
  /** När källan senast ändrade datan, om källan anger det. */
  sourceUpdatedAt: z.string().optional(),
  rawSha256: z.string().optional(),
  geoVersion: z.string().min(1),
  /** Indelning i källan när den skiljer sig från geoVersion, t.ex. "RegSO 2020" när värdena räknats om med nyckeln. */
  sourceGeoVersion: z.string().optional(),
  coverage: z.object({ expected: z.number().int().nonnegative(), withValue: z.number().int().nonnegative() }),
  validation: z.object({
    status: ValidationStatus,
    warnings: z.array(z.string()),
    errors: z.array(z.string()),
  }),
});
export type PeriodEntry = z.infer<typeof PeriodEntry>;

export const ManifestDataset = DatasetMeta.extend({
  source: SourceInfo,
  /** Alla publicerade perioder, äldst först. */
  periods: z.array(PeriodEntry).min(1),
  /** Den period sajten visar som standard: senaste godkända. */
  latestPeriod: z.string(),
  /** När nästa period väntas, om känt (ISO-datum). */
  expectedNext: z.string().optional(),
});
export type ManifestDataset = z.infer<typeof ManifestDataset>;

export const Manifest = z.object({
  generatedAt: z.string().datetime(),
  /** Sant så länge sajten visar data som inte gått igenom den riktiga pipelinen. */
  containsTestData: z.boolean(),
  datasets: z.array(ManifestDataset),
});
export type Manifest = z.infer<typeof Manifest>;

/** En periodfil: värden per områdeskod. null = uppgift saknas (aldrig 0). */
export const PeriodFile = z.object({
  datasetId: z.string(),
  period: z.string(),
  geoLevel: GeoLevel,
  geoVersion: z.string(),
  values: z.record(z.string(), z.union([z.number(), z.string(), z.null()])),
});
export type PeriodFile = z.infer<typeof PeriodFile>;
