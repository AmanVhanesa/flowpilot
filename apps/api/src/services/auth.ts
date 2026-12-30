import { hash, verify } from '@node-rs/argon2';
import { config } from '../config.js';
import { sendEmail } from '../email/send.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { HttpError, isDuplicateKey } from '../lib/errors.js';
import { PasswordReset } from '../models/PasswordReset.js';
import { User, type UserDoc } from '../models/User.js';
import { endAllSessions, startSession } from './tokens.js';

const RESET_TTL_MS = 30 * 60_000;

/** argon2id with the library defaults, which follow the OWASP recommendation. */
export const hashPassword = (password: string) => hash(password);

// Verified against when the account doesn't exist, so both cases take equally long.
const decoyHash = hashPassword(randomToken());

export async function signUp(input: { name: string; email: string; password: string }) {
  let user: UserDoc;
  try {
    user = await User.create({
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
    });
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    const message = 'An account with this email already exists';
    throw new HttpError(409, 'email_taken', message, { email: message });
  }
  return { user, tokens: await startSession(user._id) };
}

export async function logIn(email: string, password: string) {
  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = await verify(user?.passwordHash ?? (await decoyHash), password);
  if (!user || !ok) throw new HttpError(401, 'bad_credentials', 'Wrong email or password');
  if (user.disabledAt) throw accountDisabled();
  return { user, tokens: await startSession(user._id) };
}

export const accountDisabled = () =>
  new HttpError(403, 'account_disabled', 'This account has been disabled. Contact support if you think this is a mistake.');

/** Says nothing about whether the account exists. */
export async function requestPasswordReset(email: string) {
  const user = await User.findOne({ email, disabledAt: null });
  if (!user) return;
  const token = randomToken();
  await PasswordReset.create({ user: user._id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) });
  await sendEmail({
    to: user.email,
    subject: 'Reset your FlowPilot password',
    text: `Open this link within 30 minutes to choose a new password:\n\n${config.WEB_ORIGIN}/reset-password?token=${token}\n\nIf you did not ask for this, you can ignore this email.`,
  });
}

export async function resetPassword(token: string, password: string) {
  const now = new Date();
  // Finding and spending the token is one atomic step, so it can't be used twice.
  const reset = await PasswordReset.findOneAndUpdate(
    { tokenHash: sha256(token), usedAt: null, expiresAt: { $gt: now } },
    { usedAt: now },
  );
  if (!reset) throw new HttpError(400, 'bad_reset_token', 'This link has expired or was already used. Request a new one.');

  await User.updateOne({ _id: reset.user }, { passwordHash: await hashPassword(password) });
  await PasswordReset.updateMany({ user: reset.user, usedAt: null }, { usedAt: now });
  await endAllSessions(reset.user);
}
