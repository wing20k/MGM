// Types for examples.mjs (Show me, 16 Nov 2026).
// keep: what's there now that the example keeps (a Custom photo set), rather than leaving it out.
export type Example = { name: string; about: string; props: Record<string, unknown>; keep?: string[] };
export const MORE_EXAMPLES: Partial<Record<string, Example[]>>;
