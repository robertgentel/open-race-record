/** The exact text a content fingerprint is made from: compact JSON with member names sorted. */
export function canonical(value: unknown): string;
/** Lowercase hexadecimal SHA-256 of `canonical(value)` as UTF-8. */
export function fingerprint(value: unknown): Promise<string>;
/** The part of a race record that the fingerprint without names covers. */
export function withoutNames(record: unknown): Record<string, unknown>;
/** `fingerprint(withoutNames(record))`. Unchanged when a participant's name is corrected, hidden or added. */
export function fingerprintWithoutNames(record: unknown): Promise<string>;
/** Reads JSON text or UTF-8 bytes, refusing a repeated member name, an integer beyond 2^53 - 1 and text that is not Unicode. */
export function parseStrict(input: string | Uint8Array): unknown;
/** The name of the rule `fingerprint` applies. Store it beside the fingerprint. */
export const WHOLE_RULE: "orr-whole-1";
/** The name of the rule `withoutNames` applies. Store it beside the fingerprint. */
export const WITHOUT_NAMES_RULE: "orr-without-names-1";
/** The participant members the rule keeps. */
export const PARTICIPANT_KEEPS: readonly string[];
