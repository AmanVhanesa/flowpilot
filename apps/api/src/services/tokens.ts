import { randomUUID } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import type { Types } from 'mongoose';
import { config } from '../config.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { RefreshToken } from '../models/RefreshToken.js';

export const ACCESS_TTL_S = 15 * 60;
export const REFRESH_TTL_S = 30 * 24 * 60 * 60;
/** Two tabs may refresh with the same token at the same moment. That is not theft. */
export const REUSE_GRACE_MS = 10_000;

const key = new TextEncoder().encode(config.JWT_SECRET);

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export const sessionExpired = () => new HttpError(401, 'session_expired', 'Your session has ended. Please log in again.');

export async function verifyAccessToken(token: string): Promise<string> {
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'] });
    return payload.sub!;
  } catch {
    throw sessionExpired();
  }
}

export const startSession = (userId: Types.ObjectId) => issue(userId, randomUUID());

async function issue(userId: Types.ObjectId, family: string): Promise<TokenPair> {
  const refreshToken = randomToken();
  await RefreshToken.create({
    user: userId,
    family,
    tokenHash: sha256(refreshToken),
    expiresAt: new Date(Date.now() + REFRESH_TTL_S * 1000),
  });
  const accessToken = await new SignJWT()
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId.toString())
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL_S}s`)
    .sign(key);
  return { accessToken, refreshToken };
}

/** Swaps a refresh token for a new pair. Each token works once. */
export async function rotate(refreshToken: string): Promise<TokenPair> {
  const tokenHash = sha256(refreshToken);
  const now = new Date();

  const fresh = await RefreshToken.findOneAndUpdate(
    { tokenHash, rotatedAt: null, revokedAt: null, expiresAt: { $gt: now } },
    { rotatedAt: now },
  );
  const token = fresh ?? (await RefreshToken.findOne({ tokenHash }));
  if (!token || token.revokedAt || token.expiresAt <= now) throw sessionExpired();

  if (!fresh && now.getTime() - token.rotatedAt!.getTime() > REUSE_GRACE_MS) {
    // Someone is replaying a used token. We can't tell who is the thief, so everyone logs in again.
    await revokeFamily(token.family);
    throw sessionExpired();
  }

  const pair = await issue(token.user, token.family);
  // A logout may have run while we were issuing. It wins.
  if (await RefreshToken.exists({ family: token.family, revokedAt: { $ne: null } })) {
    await revokeFamily(token.family);
    throw sessionExpired();
  }
  return pair;
}

const revokeFamily = (family: string) =>
  RefreshToken.updateMany({ family, revokedAt: null }, { revokedAt: new Date() });

export async function endSession(refreshToken: string) {
  const token = await RefreshToken.findOne({ tokenHash: sha256(refreshToken) });
  if (token) await revokeFamily(token.family);
}

export const endAllSessions = (userId: Types.ObjectId | string) =>
  RefreshToken.updateMany({ user: userId, revokedAt: null }, { revokedAt: new Date() });
