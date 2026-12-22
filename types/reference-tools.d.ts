import type { CalculationInput, Catalogue, DocumentRecord, Inspection, Note, Racers } from "./data";

export { eventRaces, upgrade, validate, inspect, inspectRaces, refreshCatalogue } from "./data";

export type CollectionInput = string | Uint8Array | ArrayBuffer | Map<string, Uint8Array>;
export interface CollectionManifest {
  orr: string;
  kind: "collection";
  id?: string;
  name?: string;
  layout?: "meet" | "registry";
  files: Array<{path: string; kind?: string; id?: string; sha256: string; [member: string]: unknown}>;
  [member: string]: unknown;
}

export function packCollection(input: CollectionInput, options?: {id?: string; name?: string; evidence?: string[]}): Promise<Uint8Array>;
export function auditCollection(input: CollectionInput): Promise<{
  issues: string[];
  inputs: Array<CalculationInput & {path: string; status: "current" | "historical" | "unresolved" | "missing" | "ambiguous"}>;
  evidence: Array<{path: string; visibility: "public" | "private"}>;
  warnings: string[];
}>;
export function verifyCollection(input: CollectionInput): Promise<{
  manifest: CollectionManifest; records: Map<string, DocumentRecord>; warnings: string[];
}>;
export function refreshCatalogueFile(path: string): Promise<Catalogue>;
export function checkFiles(paths: Array<string | URL>, options?: {level?: "valid" | "consistent"}): Promise<Array<Inspection & {path: string | URL; kind: string}>>;

export interface RacerDecision {
  from: string;
  into: string;
  reason: string;
  by?: string;
  date?: string;
  source?: string;
  note?: Note;
}

export function mergeRacers(registry: Racers, decision: RacerDecision): Racers;
export function splitRacers(registry: Racers, decision: RacerDecision & {
  entries: Array<{race: string; participant: string; source?: string; basis?: string; note?: Note}>;
}): Racers;
export function publicCopy(record: unknown, options?: {registry?: Racers}): DocumentRecord;
