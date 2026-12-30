import { HttpError, notFound } from '../lib/errors.js';
import { Subscription } from '../models/Subscription.js';
import { User, type UserDoc } from '../models/User.js';
import { Website } from '../models/Website.js';
import { planOf } from './plans.js';
import { endAllSessions } from './tokens.js';

const PAGE_SIZE = 25;

export async function listUsers(search: string, page: number) {
  const pattern = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = pattern
    ? { $or: [{ email: { $regex: pattern, $options: 'i' } }, { name: { $regex: pattern, $options: 'i' } }] }
    : {};
  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE),
    User.countDocuments(filter),
  ]);

  const ids = users.map((u) => u._id);
  const [subscriptions, counts] = await Promise.all([
    Subscription.find({ user: { $in: ids } }),
    Website.aggregate<{ _id: unknown; n: number }>([
      { $match: { user: { $in: ids } } },
      { $group: { _id: '$user', n: { $sum: 1 } } },
    ]),
  ]);
  const subByUser = new Map(subscriptions.map((s) => [String(s.user), s]));
  const countByUser = new Map(counts.map((c) => [String(c._id), c.n]));

  return {
    users: users.map((u) => ({
      id: u.id as string,
      name: u.name,
      email: u.email,
      role: u.role,
      disabled: Boolean(u.disabledAt),
      plan: planOf(subByUser.get(u.id as string) ?? null).name,
      websites: countByUser.get(u.id as string) ?? 0,
      createdAt: u.createdAt,
    })),
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    total,
  };
}

export async function setDisabled(admin: UserDoc, userId: string, disabled: boolean) {
  if (admin.id === userId) throw new HttpError(409, 'own_account', 'You cannot disable your own account');
  const user = await User.findByIdAndUpdate(userId, { disabledAt: disabled ? new Date() : null });
  if (!user) throw notFound('User');
  if (disabled) await endAllSessions(userId);
}
