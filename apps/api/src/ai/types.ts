import { z } from 'zod';

const lower = (v: unknown) => (typeof v === 'string' ? v.toLowerCase() : v);

// Models tend to echo the report's category names instead of the ones we ask for.
const ALIASES: Record<string, string> = { performance: 'speed', security: 'seo' };
const category = z.preprocess((v) => {
  const name = lower(v);
  return typeof name === 'string' ? (ALIASES[name] ?? name) : name;
}, z.enum(['seo', 'speed', 'accessibility', 'content']));

export const suggestionSchema = z.object({
  title: z.string().min(3).max(200),
  category,
  priority: z.preprocess(lower, z.enum(['high', 'medium', 'low'])),
  why: z.string().min(3).max(1000),
  how: z.string().min(3).max(2000),
  issueIds: z.array(z.string()).default([]),
});

/** One malformed suggestion is dropped instead of failing the whole reply. */
export const analysisSchema = z.object({
  summary: z.string().min(3).max(1500),
  suggestions: z
    .array(z.unknown())
    .transform((items) => items.flatMap((item) => suggestionSchema.safeParse(item).data ?? []).slice(0, 12)),
});

export type Suggestion = z.infer<typeof suggestionSchema>;
export type Analysis = z.infer<typeof analysisSchema>;
