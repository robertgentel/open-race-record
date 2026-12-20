export * from "./data";

export const version: string;
export function enhance(root: unknown): void;
export function renderHTML(record: unknown, options?: object): string;
export function renderTable(...args: unknown[]): string;
export function renderLeaderboard(record: unknown, options?: object): string;
export function leaderboardRows(record: unknown, options?: object): unknown;
export function renderRacerSummary(...args: unknown[]): string;
export function renderRatingHistory(...args: unknown[]): string;
export function profileModel(...args: unknown[]): unknown;
export function renderProfileParts(...args: unknown[]): string;
export function renderProfileSection(...args: unknown[]): string;
export function renderProfile(...args: unknown[]): string;
export function measureText(...args: unknown[]): string;
export function _secs(...args: unknown[]): string;
