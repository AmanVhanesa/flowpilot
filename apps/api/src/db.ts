import mongoose from 'mongoose';
import { AuditRun } from './models/AuditRun.js';
import { MockSubscription } from './models/MockSubscription.js';
import { PasswordReset } from './models/PasswordReset.js';
import { RefreshToken } from './models/RefreshToken.js';
import { Subscription } from './models/Subscription.js';
import { User } from './models/User.js';
import { WebhookEvent } from './models/WebhookEvent.js';
import { Website } from './models/Website.js';

const models = [User, RefreshToken, PasswordReset, Subscription, WebhookEvent, MockSubscription, Website, AuditRun];

export async function connectDb(uri: string) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  // Several guarantees (one active run per site, one result per slot, one webhook
  // per event) are unique indexes, so don't accept work until they exist.
  await Promise.all(models.map((m) => m.createIndexes()));
}

export const disconnectDb = () => mongoose.disconnect();
