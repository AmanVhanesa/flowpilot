import type { AuditReport } from '../audit/types.js';
import { config } from '../config.js';
import { TransientError } from '../lib/retry.js';
import { chatModel, complete } from './client.js';
import { buildMessages } from './prompt.js';
import { suggestFromRules } from './rules.js';
import { type Analysis, analysisSchema } from './types.js';

export async function analyseReport(report: AuditReport): Promise<Analysis & { model: string }> {
  if (config.AI_PROVIDER === 'rules') return { ...suggestFromRules(report), model: 'built-in rules' };

  const reply = await complete(buildMessages(report));
  return { ...parseReply(reply, report), model: chatModel() };
}

/** Never trust the shape of a model's reply. A bad one is retried like any other hiccup. */
export function parseReply(reply: string, report: AuditReport): Analysis {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  let json: unknown;
  try {
    json = JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw new TransientError('The AI model did not return valid JSON');
  }
  const parsed = analysisSchema.safeParse(json);
  // A flawless report leaves nothing to suggest. Any other report should produce something.
  const isEmpty = parsed.data?.suggestions.length === 0 && report.issues.length > 0;
  if (!parsed.success || isEmpty) throw new TransientError('The AI model returned an incomplete answer');

  const known = new Set(report.issues.map((i) => i.id));
  return {
    summary: parsed.data.summary,
    suggestions: parsed.data.suggestions.map((s) => ({ ...s, issueIds: s.issueIds.filter((id) => known.has(id)) })),
  };
}
