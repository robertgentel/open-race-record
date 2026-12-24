import type * as tools from "./reference-tools";
import type { validateRuleInput, validate, createChanges, applyChanges, replayHistory } from "./data";
import type { canonical, fingerprint, fingerprintWithoutNames, parseStrict } from "./fingerprint";

type Adapter<F> = F extends (...args: infer P) => infer R ? (...args: P) => Awaited<R> | Promise<Awaited<R>> : never;
type ToolAdapters = { [K in keyof typeof tools]?: Adapter<(typeof tools)[K]> };

export interface StandingsInput {
  rounds: Array<{ order: string[]; weight?: number }>;
}

export interface StandingsResult {
  standings: Array<{ participant: string; position: number; points: number }>;
}

export type ConformanceAdapters = ToolAdapters & {
  validateRuleInput?: Adapter<typeof validateRuleInput>;
  validate?: Adapter<typeof validate>;
  createChanges?: Adapter<typeof createChanges>;
  applyChanges?: Adapter<typeof applyChanges>;
  replayHistory?: Adapter<typeof replayHistory>;
  canonical?: Adapter<typeof canonical>;
  fingerprint?: Adapter<typeof fingerprint>;
  fingerprintWithoutNames?: Adapter<typeof fingerprintWithoutNames>;
  parseStrict?: Adapter<typeof parseStrict>;
  calculateStandings?: (profile: "season-points-v1", parameters: {
    points: { from: "finish" | "official"; by_position: number[]; beyond: number };
  }, input: StandingsInput) => StandingsResult | Promise<StandingsResult>;
};

export type ConformanceResult = {name: string; ok: true} |
  ({name: string; ok: false} & ({error: string} | {actual: unknown; expected: unknown}));

export function runConformance(overrides?: ConformanceAdapters): Promise<ConformanceResult[]>;
