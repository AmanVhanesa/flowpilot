import type { AuditReport } from '../audit/types.js';
import { config } from '../config.js';
import { TransientError } from '../lib/retry.js';
import { chatModel, complete } from './client.js';
import { buildMessages } from './prompt.js';
import { suggestFromRules } from './rules.js';
import { type Analysis, analysisSchema, type Suggestion } from './types.js';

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

  return {
    summary: parsed.data.summary,
    suggestions: parsed.data.suggestions
      .map((s) => groundInReport(s, report))
      .sort((a, b) => LEVELS.indexOf(a.priority) - LEVELS.indexOf(b.priority)),
  };
}

const LEVELS = ['high', 'medium', 'low'] as const;

/**
 * Drops references to issues that don't exist, and takes the priority from the
 * issues it does fix. Models like to call everything urgent; our checks don't.
 */
function groundInReport(suggestion: Suggestion, report: AuditReport): Suggestion {
  const issues = report.issues.filter((i) => suggestion.issueIds.includes(i.id));
  const priority = LEVELS.find((level) => issues.some((i) => i.severity === level)) ?? suggestion.priority;
  return { ...suggestion, priority, issueIds: issues.map((i) => i.id) };
}
