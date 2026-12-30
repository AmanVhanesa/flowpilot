import { mockGateway } from '../billing/index.js';
import { MOCK_CARDS } from '../billing/mockGateway.js';
import { config } from '../config.js';
import { connectDb, disconnectDb } from '../db.js';
import { logger } from '../lib/logger.js';
import { Subscription } from '../models/Subscription.js';
import { User } from '../models/User.js';
import { hashPassword } from '../services/auth.js';
import { createWebsite } from '../services/websites.js';

const DEMO_SITES = ['https://edgelinktechnology.com', 'https://nodejs.org'];

/** Safe to run on every deploy: accounts that already exist are left alone. */
async function ensureUser(name: string, email: string, password: string, role: 'user' | 'admin') {
  const existing = await User.findOne({ email });
  if (existing) return { user: existing, created: false };
  const user = await User.create({ name, email, role, passwordHash: await hashPassword(password) });
  return { user, created: true };
}

await connectDb(config.MONGODB_URI);
await ensureUser('Admin', config.ADMIN_EMAIL, config.ADMIN_PASSWORD, 'admin');
const { user: demo, created } = await ensureUser('Demo User', config.DEMO_EMAIL, config.DEMO_PASSWORD, 'user');

// With Stripe the demo account stays on Free, because subscribing takes a real test checkout.
if (created && config.BILLING_PROVIDER === 'mock' && !(await Subscription.exists({ user: demo._id }))) {
  const { url } = await mockGateway.createCheckout({ userId: demo.id as string, plan: 'pro' });
  await mockGateway.pay(url.split('/').pop()!, demo.id as string, MOCK_CARDS.success);
}
if (created) {
  const sites = config.BILLING_PROVIDER === 'mock' ? DEMO_SITES : DEMO_SITES.slice(0, 1);
  for (const url of sites) {
    try {
      await createWebsite(demo, { url, intervalMinutes: 24 * 60 });
    } catch (err) {
      logger.warn({ err, url }, 'could not add demo website');
    }
  }
}

logger.info(`Seeded ${config.DEMO_EMAIL} and ${config.ADMIN_EMAIL}`);
await disconnectDb();
