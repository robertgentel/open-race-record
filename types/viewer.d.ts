import type { DocumentRecord } from "./data";

type Row = Record<string, any>;
// Editors suggest the named options. Code written against looser types still compiles.
type Loose<T> = T | object;
/** HTML from trusted application code. Escape any record text you add. */
export type TrustedHTML = string;

export interface LinkTarget {
  kind: string;
  id: string;
  classId?: string;
  division?: string;
  sessionId?: string;
  heatId?: string;
  path?: string;
}

export function resultNotes(entry: unknown, options?: TableOptions): string;
export function inferenceNotes(inferred: unknown, options?: TableOptions): string;
export interface TableOptions {
  evidenceLanguage?: string;
  evidenceLabel?: (key: string, fallback: string) => string;
  /** Visible column keys, in order. Keys without data are skipped. */
  columns?: readonly string[];
  labels?: Record<string, string>;
  /** Text for a missing value. */
  empty?: string;
  extraColumns?: ReadonlyArray<{
    key: string;
    label: string;
    numeric?: boolean;
    value(entry: Row, index: number): unknown;
    href?(entry: Row, index: number): string | null | undefined;
  }>;
  renderers?: Record<string, (entry: Row, context: {html: TrustedHTML; key: string; index: number; kind: string}) =>
    TrustedHTML | null | undefined>;
  styles?: {columns?: Record<string, string>; [part: string]: string | Record<string, string> | undefined};
  participants?: readonly object[];
  organizations?: readonly object[];
  participant?(id: string): object | undefined;
  /** Link for a racer profile. */
  href?(person: Row): string | null | undefined;
  /** Replaces the default escaped name. */
  name?(person: Row): TrustedHTML;
  comparison?(entry: Row, index: number): {
    qualifying?: number; change?: number; speed?: number; tq?: boolean;
  } | null | undefined;
  /** A rating snapshot whose participant IDs match the table. */
  rating?: object;
  ariaLabel?: string;
  /** Write the racer cell as a row header, so screen readers say whose row it is. */
  rowHeaders?: boolean;
  /** Omit the stable data attributes and class names on result rows. */
  hooks?: boolean;
  lapNumbers?: boolean;
  showExcludedTimes?: boolean;
  compactLaps?: boolean;
}

export interface LeaderboardOptions extends TableOptions {
  type?: "standings" | "classifications" | "ratings";
  seriesId?: string;
  classId?: string;
  division?: string;
  classificationId?: string;
  participantId?: string;
  ratingId?: string;
  system?: string;
  afterRound?: string;
  asOf?: string;
  rounds?: readonly object[];
  interactive?: boolean;
  omit?: readonly string[];
}

export type RaceView = "race" | "summary" | "class" | "division" | "finish" | "qualifying" | "speed" | "points" |
  "grid" | "sessions" | "bracket" | "heat" | "laps" | "racers" | "rulings";

export interface ProfileOptions {
  /** Write the first cell of each table row as a row header. */
  rowHeaders?: boolean;
  contextId?: string;
  system?: string;
  dimension?: string;
  sections?: readonly string[];
  /** Permit the profile's remote HTTPS photo. Off by default. */
  showPhoto?: boolean;
  interactive?: boolean;
  hooks?: boolean;
  [option: string]: unknown;
}

export interface RenderOptions extends Omit<LeaderboardOptions, "type"> {
  type?: string;
  view?: RaceView | "leaderboard" | "standings" | "classifications" | "ratings" | "event" | "profile" | (string & {});
  sessionId?: string;
  heatId?: string;
  bracketId?: string;
  contextId?: string;
  /** Required when several views share one page. */
  idPrefix?: string;
  /** Session kinds that start open. */
  open?: readonly string[];
  /** URL for a heading. Return null to leave it as text. */
  link?(target: LinkTarget): string | null | undefined;
  /** Resolved member documents by path, for an event. */
  records?: Iterable<readonly [string, object]>;
  [option: string]: unknown;
}

export interface SummaryOptions extends LeaderboardOptions {
  skillsOnly?: boolean;
  dimension?: string;
}

export interface ProfileModel {
  identity: Row;
  participant: Row;
  context: Row | null;
  stats: Row[];
  ratings: Row[];
  history: Row[];
  standings: Row[];
  awards: Row[];
  results: Row[];
  head_to_head: Row[];
}

export const version: string;
export function renderHTML(record: unknown, options?: Loose<RenderOptions>): string;
export function renderTable(board: unknown, options?: Loose<TableOptions>): string;
export function renderLeaderboard(record: unknown, options?: Loose<LeaderboardOptions>): string;
export function leaderboardRows(board: unknown, options?: Loose<Pick<LeaderboardOptions, "participants" | "participantId">>):
  Array<{entry: Row; cells: Record<string, any>}>;
export function renderRacerSummary(record: unknown, options?: Loose<SummaryOptions>): string;
export function renderRatingHistory(record: unknown, options?: Loose<SummaryOptions>): string;
export function profileModel(profile: unknown, options?: Loose<Pick<ProfileOptions, "contextId" | "system">>): ProfileModel;
export function renderProfileParts(model: ProfileModel | object,
  components: Loose<Partial<Record<keyof ProfileModel, (part: any, model: ProfileModel) => TrustedHTML | null | undefined>>>,
  order?: readonly string[]): string;
export function renderProfileSection(profile: unknown, section: string, options?: Loose<ProfileOptions>): string;
export function renderProfile(profile: unknown, options?: Loose<ProfileOptions>): string;
/** Turn on search, sorting and chart controls in markup already on the page. */
export function enhance(root: unknown): void;
export function measureText(name: unknown): string;
/** @internal */
export function _secs(value: unknown): string;

export type { DocumentRecord };

/** Column definitions belong to the host. Only the row values may be untrusted. */
export interface RankingColumn<T> {
  k: string;
  label: TrustedHTML;
  cls?: string;
  num?: boolean | number;
  nosort?: boolean;
  descending?: boolean;
  nosub?: boolean;
  sub?: string;
  main?: boolean;
  html?: (row: T) => TrustedHTML;
  flag?: (row: T) => TrustedHTML;
  sort?: (row: T) => number | string | null;
}
export interface RankingOptions<T> {
  siteKind?: "club" | "archive";
  rowCls?: (row: T) => string;
  before?: (rows: readonly T[]) => TrustedHTML;
  after?: (row: T, next?: T) => TrustedHTML;
}
export function renderRankingTable<T>(columns: RankingColumn<T>[], rows: readonly T[], key: string,
  ascending?: boolean, options?: RankingOptions<T>, compact?: boolean, escape?: (value: unknown) => string): string;
export function rankingLayout<T>(columns: RankingColumn<T>[], options: RankingOptions<T>, compact: boolean,
  escape: (value: unknown) => string): {shown: RankingColumn<T>[]; row: (data:T, index:number) => string};
export function wireRankingTable(table: HTMLTableElement): void;
