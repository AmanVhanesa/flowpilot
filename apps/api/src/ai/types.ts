import { z } from 'zod';

export const suggestionSchema = z.object({
  title: z.string().min(3).max(200),
  category: z.enum(['seo', 'speed', 'accessibility', 'content']),
  priority: z.enum(['high', 'medium', 'low']),
  why: z.string().min(3).max(1000),
  how: z.string().min(3).max(2000),
  issueIds: z.array(z.string()).default([]),
});

export const analysisSchema = z.object({
  summary: z.string().min(3).max(1500),
  suggestions: z.array(suggestionSchema).min(1).max(12),
});

export type Suggestion = z.infer<typeof suggestionSchema>;
export type Analysis = z.infer<typeof analysisSchema>;
