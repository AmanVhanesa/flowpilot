import { z } from 'zod';

const flag = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const optional = z.string().optional();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/flowpilot'),
  WEB_ORIGIN: z.url().default('http://localhost:3000'),
  /** Number of reverse proxies in front of the API, used to find the real client IP. */
  TRUST_PROXY: z.coerce.number().default(0),

  JWT_SECRET: z.string().default('dev-only-secret-change-me-in-production'),

  BILLING_PROVIDER: z.enum(['stripe', 'mock']).default('mock'),
  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,
  MOCK_WEBHOOK_SECRET: z.string().default('dev-only-mock-webhook-secret'),

  AI_PROVIDER: z.enum(['openrouter', 'groq', 'gemini', 'ollama', 'rules']).default('rules'),
  AI_API_KEY: optional,
  AI_MODEL: optional,
  AI_BASE_URL: optional,

  PAGESPEED_API_KEY: optional,

  SMTP_URL: optional,
  MAIL_FROM: z.string().default('FlowPilot <no-reply@flowpilot.local>'),

  RUN_WORKER: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(3),

  /** Lets tests crawl a fixture server on localhost. Refused in production. */
  CRAWLER_ALLOW_PRIVATE_NETWORK: flag,

  DEMO_EMAIL: z.string().default('demo@flowpilot.dev'),
  DEMO_PASSWORD: z.string().default('demo-pass-2468'),
  ADMIN_EMAIL: z.string().default('admin@flowpilot.dev'),
  ADMIN_PASSWORD: z.string().default('admin-pass-2468'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  // `FOO=` in a .env file means the same as FOO not being there.
  const config = schema.parse(Object.fromEntries(Object.entries(env).filter(([, value]) => value !== '')));
  const problems: string[] = [];

  if (config.BILLING_PROVIDER === 'stripe') {
    if (!config.STRIPE_SECRET_KEY) problems.push('BILLING_PROVIDER=stripe needs STRIPE_SECRET_KEY');
    if (!config.STRIPE_WEBHOOK_SECRET) problems.push('BILLING_PROVIDER=stripe needs STRIPE_WEBHOOK_SECRET');
  }
  if (config.STRIPE_SECRET_KEY && !/^(sk|rk)_test_/.test(config.STRIPE_SECRET_KEY)) {
    problems.push('STRIPE_SECRET_KEY must be a test-mode key');
  }
  if (['openrouter', 'groq', 'gemini'].includes(config.AI_PROVIDER) && !config.AI_API_KEY) {
    problems.push(`AI_PROVIDER=${config.AI_PROVIDER} needs AI_API_KEY`);
  }

  if (config.NODE_ENV === 'production') {
    if (config.JWT_SECRET.startsWith('dev-only') || config.JWT_SECRET.length < 32) {
      problems.push('JWT_SECRET must be a random string of at least 32 characters');
    }
    if (config.BILLING_PROVIDER === 'mock' && config.MOCK_WEBHOOK_SECRET.startsWith('dev-only')) {
      problems.push('MOCK_WEBHOOK_SECRET must be changed');
    }
    if (!env.ADMIN_PASSWORD) problems.push('ADMIN_PASSWORD must be set');
    if (config.CRAWLER_ALLOW_PRIVATE_NETWORK) {
      problems.push('CRAWLER_ALLOW_PRIVATE_NETWORK cannot be used');
    }
  }

  if (problems.length > 0) throw new Error(`Invalid configuration:\n- ${problems.join('\n- ')}`);
  return config;
}

export const config = loadConfig(process.env);
