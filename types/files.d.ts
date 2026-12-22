import type { Inspection } from "./data";

/** Validate files together, including references between them. */
export function checkFiles(paths: Iterable<string | URL>): Promise<Array<Inspection & {path: string | URL; kind: string}>>;
/** Validate, then write formatted JSON. Resolves to any warnings. */
export function writeFile(path: string | URL, record: unknown): Promise<string[]>;
