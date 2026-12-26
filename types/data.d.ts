export type Version = "0.4" | "0.5" | "0.6" | "0.7" | "0.8" | "0.9" | "0.10" | "0.11" | "0.12" | "0.13" | "0.14" | "0.15";
export type ActivityStatus = "practice" | "exhibition" | "cancelled" | "postponed";
export type SystemIds = Record<string, string | number>;
export type Note = string | string[];

export interface EvidenceClaim {
  coverage: "complete" | "partial" | "missing" | "lost" | "unknown" | "not-applicable";
  origin?: "recorded" | "transcribed" | "corrected" | "reconstructed" | "mixed";
  source?: string;
  note?: Note;
}

export type Evidence = Partial<Record<
  "participants" | "qualifying" | "finish" | "results" | "laps" | "standings" | "original", EvidenceClaim>>;

export interface Source {
  url?: string;
  file?: string;
  retrieved?: string;
  sha256?: string;
  title?: string;
  note?: Note;
  archive?: string;
  archived_at?: string;
  visibility?: "public" | "private";
  licence?: string;
}

export interface SportingLocation {
  venue_ref?: string;
  track_ref?: string;
  layout_ref?: string;
}

export interface SportingContext extends SportingLocation {
  organizer?: string;
  organizers?: string[];
  designations?: Array<{
    label: string;
    by: string;
    authority: "organizer" | "third-party";
    date?: string;
    source?: string;
  }>;
}

export interface CalculationInput {
  kind: "race" | "event" | "season" | "racers" | "interpretation" | "leaderboard";
  id: string;
  fingerprint: string;
  revision?: string;
}

export interface Calculation {
  engine: string;
  version?: string;
  calculated_at?: string;
  scope?: string;
  configuration?: Record<string, unknown>;
  rules?: Array<{id: string; version: string; content: string}>;
  inputs: CalculationInput[];
}

/** A year, a year and month, or a full day: "1998", "1998-07" or "1998-07-14". Partial since ORR 0.14. */
export type PartialDate = string;

/** The first and last day a date could mean, for comparing. Null when the text isn't a date. */
export function dateRange(text: unknown): {first: string; last: string} | null;

/** How far behind the first-placed entry of the same list, as printed. At least one of the two. ORR 0.14. */
export type Gap = { time: number; laps?: number } | { time?: number; laps: number };

/** Facts worked out rather than stated by the source: field name to the reason. ORR 0.14. */
export type Inferred<Field extends string> = Partial<Record<Field, string>>;

export interface Penalty {
  time_s?: number;
  /** Whether the published time already includes time_s. Absent when not known. ORR 0.14. */
  included?: boolean;
  [member: string]: unknown;
}

export interface RaceEvent extends SportingContext {
  id: string;
  name?: string;
  date?: PartialDate;
  date_end?: PartialDate;
  inferred?: Inferred<"date" | "date_end" | "start_time" | "timezone" | "venue" | "city" | "country">;
  /** When the event started, as recorded or as announced. ORR 0.13. */
  start_time?: string;
  ids?: SystemIds;
  timezone?: string;
  status?: ActivityStatus;
  /** What the publisher says the event was. ORR 0.12. */
  activity?: "race" | "practice" | "exhibition" | "test";
  /** How wide a field the publisher says the event was for. ORR 0.12. */
  level?: "local" | "regional" | "national" | "continental" | "world";
  /** Whether the publisher says the event was part of a championship. ORR 0.12. */
  championship?: "none" | "round" | "final";
  postponed_to?: string;
  sources?: Source[];
  [member: string]: unknown;
}

export interface Session {
  id: string;
  kind: string;
  date?: PartialDate;
  status?: ActivityStatus | "planned" | "run" | "changed";
  postponed_to?: string;
  [member: string]: unknown;
}

export type Classification = {
  id: string;
  kind: string;
  published: boolean;
  entries: Array<Record<string, unknown>>;
  [member: string]: unknown;
} & ({ comparable?: never } | { comparable: false; reason: string; by?: string; date?: string });

export interface DocumentRecord {
  orr: Version;
  kind?: string;
  [member: string]: unknown;
}

export interface EventRecord extends DocumentRecord, SportingContext {
  orr: "0.10" | "0.11" | "0.12" | "0.13" | "0.14" | "0.15";
  kind: "event";
  id: string;
  name: string;
  date?: PartialDate;
  date_end?: PartialDate;
  inferred?: Inferred<"date" | "date_end" | "timezone" | "venue" | "city" | "country">;
  timezone?: string;
  members?: Array<{kind: "race" | "event"; id: string; name?: string}>;
  sources?: Source[];
}

export function eventRaces(id: string, documents: Iterable<DocumentRecord>): Race[];

export interface Race extends DocumentRecord {
  kind?: "race";
  event: RaceEvent;
  courses?: Array<SportingLocation & {id: string; [member: string]: unknown}>;
  participants: Array<{ id: string; representing_country?: string; unnamed?: true; [member: string]: unknown }>;
  sessions?: Session[];
  classifications?: Classification[];
  field_size?: number;
  field_size_evidence?: { basis: "starters" | "entrants"; source: Source; value: number | string };
  evidence?: Evidence;
}

export interface Racer {
  id: string;
  name?: string;
  callsign?: string;
  private?: boolean;
  title_form?: "feminine" | "masculine";
  title_form_source?: string;
  countries?: Array<{ country: string; from?: string; to?: string; source?: string; basis?: string; note?: Note }>;
  [member: string]: unknown;
}

export interface Racers extends DocumentRecord {
  kind: "racers";
  racers: Racer[];
}

export interface CatalogueSnapshot {
  event: string;
  ids?: SystemIds;
  classes?: string[];
  name?: string;
  date?: PartialDate;
  fingerprint: string;
  revision?: string;
  participants: number;
  sessions: number;
  heats: number;
  lap_times: number;
  classifications: number;
  evidence?: Evidence;
  audit?: Record<string, unknown>;
}

export interface Catalogue extends DocumentRecord {
  kind: "catalogue";
  races: Array<{
    id: string;
    record?: ({ path: string } | { url: string }) & { member?: string };
    snapshot?: CatalogueSnapshot;
    [member: string]: unknown;
  }>;
}

export interface Validation { valid: boolean; errors: string[] }
export interface Inspection extends Validation { warnings: string[] }
export type Supplied<T> = Iterable<readonly [string, T]> | AsyncIterable<readonly [string, T]>;

export type ResultRow = {
  position?: number;
  status?: "finished" | "dnf" | "dns" | "dnq" | "dq" | "nc";
} & (
  | { participant: string; unnamed?: never; placeKey?: never }
  | { participant: null; unnamed: true; placeKey: string }
);

/** "consistent" also refuses a record whose own facts contradict each other. */
export type ConformanceLevel = "valid" | "consistent";
export function validate(document: unknown, options?: {level?: ConformanceLevel}): Validation;
export function inspect(document: unknown): Inspection;
export interface Issue {
  /** A check such as "ORR-003", "schema" for a structural rule, or "record" when the document can't be read at all. */
  code: string;
  severity: "error" | "warning";
  /** Present when the consistent level refuses this warning. */
  level?: "consistent";
  /** English text. Translate from the code, keyword and params. */
  message: string;
  /** JSON Pointer to the value, for a schema issue. */
  path?: string;
  /** The JSON Schema rule that failed and its details. */
  keyword?: string;
  params?: Record<string, unknown>;
}
/** The findings of inspect() as data, for an editor or a translation. */
export function diagnose(document: unknown): {valid: boolean; issues: Issue[]};
export function normalize(document: unknown): DocumentRecord;
export function resultRows(document: unknown, classificationId: string): ResultRow[];
export function read(input: string | Uint8Array): DocumentRecord;
/** Converts to the newest version, or to an earlier one that readers you support accept. */
export function upgrade(document: unknown, options?: {to?: "0.7" | "0.8" | "0.9" | "0.10" | "0.11" | "0.12" | "0.13" | "0.14" | "0.15"}): DocumentRecord;
export function write(document: unknown): string;
export { canonical, fingerprint, withoutNames, fingerprintWithoutNames } from "./fingerprint";
/** A new ID that says nothing about what it names: 20 random characters. Make it once and store it. */
export function newId(): string;
/** Participants and racers whose `id` or `ref` spells their own name or callsign. Not part of validation. */
export function idsFromNames(record: unknown): Array<{list: "participants" | "racers"; id: unknown; member: "id" | "ref"; from: "name" | "callsign"}>;
export function inspectRaces(records: Supplied<unknown>): Promise<{ warnings: string[] }>;
export function catalogueSnapshot(record: unknown, options?: { revision?: string }): Promise<CatalogueSnapshot>;
export function refreshCatalogue(catalogue: Catalogue, records: Supplied<{record: unknown; revision?: string}>,
  options?: { partial?: boolean }): Promise<Catalogue>;

export function measure(label: string): string;
export function describeMeasure(label: string): Record<string, unknown>;
export function declareExtension<T extends DocumentRecord>(doc: T, key: string, declaration: {about: string; [member: string]: unknown}): T;
export function getExtension(object: object, key: string): unknown;
export function readSeason(input: Uint8Array): Promise<Record<string, unknown>>;
export function writeSeason(input: object, options?: object): Promise<Uint8Array>;
export function startHistory(record: unknown): Promise<Record<string, unknown>>;
export function appendRevision(bundle: object, record: unknown, entry: object): Promise<Record<string, unknown>>;
export function atRevision(bundle: object, revision: string): Promise<DocumentRecord>;
export function undoRevision(bundle: object, revision: string, entry: object): Promise<Record<string, unknown>>;
export function readHistory(bytes: Uint8Array, options?: object): Promise<Record<string, unknown>>;
export function writeHistory(bundle: object): Promise<Uint8Array>;
export function selectRevisions(collection: object, selections: readonly object[]): Promise<Record<string, unknown>>;
export function ruleReference(input: object): Promise<Record<string, unknown>>;
export function resolveRules(records: readonly unknown[], editions: readonly unknown[]): Promise<unknown>;
export function validateRuleInput(profile: string, input: unknown): Validation;
export function splitMeet(input: Race, options?: object): Promise<Map<string, Uint8Array>>;
export function openMeet(input: unknown): Promise<{
  manifest: Record<string, unknown>;
  part(path: string): Promise<unknown>;
  heat(sessionId: string, heatId: string): Promise<unknown>;
  assemble(): Promise<Race>;
}>;
export function writeMeet(input: Race, options?: object): Promise<Uint8Array>;
export function splitRegistry(input: Racers, options?: object): Promise<Map<string, Uint8Array>>;
export function openRegistry(input: unknown): Promise<{
  manifest: Record<string, unknown>;
  part(path: string): Promise<unknown>;
  racer(id: string): Promise<Racer>;
  assemble(): Promise<Racers>;
}>;
export function writeRegistry(input: Racers, options?: object): Promise<Uint8Array>;
export interface FormatPreset {
  name: string;
  session: {kind: string; format?: object; rules?: object; template?: string};
  id?: string;
  version?: string;
  description?: string;
}
export function formatPresets(): FormatPreset[];
export function sessionFromFormat(preset: FormatPreset, id: string): Session;
export function officialQualifying(record: unknown): Array<{
  classification: string;
  class: string | null;
  division?: string;
  field: string | null;
  status: "recorded" | "ambiguous" | "unavailable" | "invalid";
  positions: Array<{participant: string; position: number}>;
  topQualifiers: string[];
}>;

export type RowSelector = Record<string, string | number | boolean | null>;
export type ChangePath = (string | RowSelector)[];
export type ChangeTarget = {race: string} | {racers: string} | {record: {
  kind: "race" | "racers" | "event" | "season" | "catalogue" | "leaderboard" | "interpretation" | "profile" | "entries";
  id: string;
}};
export type ChangeOperation =
  | (ChangeTarget & {path?: ChangePath} & (
    | {op: "test" | "remove"; before: unknown}
    | {op: "replace"; before: unknown; value: unknown}
    | {op: "add"; value: unknown; insert_before?: RowSelector}))
  | {op: "reorder"; race: string; classification: string; before: string[]; value: string[]}
  | {op: "merge"; racers: string; from: string; into: string}
  | {op: "split"; racers: string; from: string; into: string; entries: {race: string; participant: string}[]};

export interface ChangeMetadata {
  reason: string;
  id?: string;
  by?: string;
  at?: string;
  sources?: Source[];
}
export interface Changes extends DocumentRecord, ChangeMetadata {
  orr: "0.11";
  kind: "changes";
  operations: ChangeOperation[];
}
export interface CorrectionHistory extends DocumentRecord {
  orr: "0.11";
  kind: "history";
  id?: string;
  originals: DocumentRecord[];
  changes: (Changes & {by: string; at: string})[];
}
export type ChangeResult =
  | {ok: true; records: DocumentRecord[]; inverse: Changes}
  | {ok: false; conflicts: {code: string; message: string; operation?: number;
      target?: {kind: string; id: string}; path?: ChangePath}[]};
export function createChanges(before: readonly DocumentRecord[], after: readonly DocumentRecord[], metadata: ChangeMetadata): Changes;
export function applyChanges(records: readonly DocumentRecord[], changes: Changes): ChangeResult;
export function replayHistory(history: CorrectionHistory): DocumentRecord[];
