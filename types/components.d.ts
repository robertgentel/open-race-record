import type { RenderOptions } from "./viewer";

export type ComponentTag = "orr-race" | "orr-results" | "orr-heats" | "orr-heat" | "orr-laps" | "orr-bracket" |
  "orr-racers" | "orr-leaderboard" | "orr-profile" | "orr-rating-history" | "orr-racer-summary";

/** Properties shared by every registered element. */
export interface ORRElementProperties {
  record: object | null;
  options: RenderOptions;
  columns: readonly string[] | string | null | undefined;
  src: string | null;
}

export const componentTags: readonly ComponentTag[];
export function renderComponent(tag: ComponentTag, record: unknown, options?: RenderOptions | object): string;
/** Runs on import in a browser. Safe to call again and a no-op without a DOM. */
export function registerElements(scope?: object): void;
