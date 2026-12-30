import { z } from 'zod';
import { config } from '../config.js';
import { TransientError } from '../lib/retry.js';

export interface Message {
  role: 'system' | 'user';
  content: string;
}

/** All of these speak the OpenAI chat format, so one small client covers them. */
const PRESETS = {
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1', model: 'openrouter/free' },
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-flash-latest' },
  ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:3b' },
};

const replySchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

function preset() {
  if (config.AI_PROVIDER === 'rules') throw new Error('No AI provider is configured');
  return PRESETS[config.AI_PROVIDER];
}

export const chatModel = () => config.AI_MODEL ?? preset().model;

export async function complete(messages: Message[]): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${config.AI_BASE_URL ?? preset().baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(config.AI_API_KEY && { authorization: `Bearer ${config.AI_API_KEY}` }),
      },
      body: JSON.stringify({
        model: chatModel(),
        messages,
        temperature: 0.2,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new TransientError('The AI service could not be reached');
  }

  if (res.status === 429 || res.status === 408 || res.status >= 500) {
    const seconds = Number(res.headers.get('retry-after'));
    const message = res.status === 429 ? 'The AI service is rate limiting us' : `The AI service answered with HTTP ${res.status}`;
    throw new TransientError(message, seconds > 0 ? seconds * 1000 : undefined);
  }
  if (!res.ok) throw new Error(`The AI service rejected the request (HTTP ${res.status})`);

  const parsed = replySchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) throw new TransientError('The AI service sent an empty answer');
  return parsed.data.choices[0]!.message.content;
}
