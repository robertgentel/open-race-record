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
/** Check the links between records in a store. No file count or size limit. */
export function auditRecords(
  records: Iterable<readonly [path: string, record: unknown]> | AsyncIterable<readonly [path: string, record: unknown]>,
  options?: {
    /** Skip validation for records the caller has just validated. */
    validated?: boolean;
    /** Source files held beside the records. Leave out to skip checking local citations. */
    evidence?: Iterable<readonly [path: string, file?: {sha256?: string}]>;
  }
): Promise<{
  /** Records that took part. Invalid ones are listed in issues instead. */
  checked: number;
  issues: string[];
  inputs: Array<CalculationInput & {path: string; status: "current" | "historical" | "unresolved" | "missing" | "ambiguous"}>;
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
export function redactedCopy(record: unknown, options?: {registry?: Racers; removedParticipants?: string[]}): DocumentRecord;
