import { Router } from 'express';
import { z } from 'zod';
import { clearSessionCookies, REFRESH_COOKIE, requireAuth, setSessionCookies } from '../middleware/auth.js';
import { authLimit, resetLimit } from '../middleware/rateLimit.js';
import type { UserDoc } from '../models/User.js';
import * as auth from '../services/auth.js';
import { getUserPlan } from '../services/plans.js';
import { endSession, rotate, sessionExpired } from '../services/tokens.js';

const email = z.email('Enter a valid email address').max(200).toLowerCase();
const newPassword = z.string().min(10, 'Use at least 10 characters').max(200, 'Use at most 200 characters');

const signUpBody = z.object({ name: z.string().trim().min(1, 'Enter your name').max(80), email, password: newPassword });
const logInBody = z.object({ email, password: z.string().min(1, 'Enter your password').max(200) });
const forgotBody = z.object({ email });
const resetBody = z.object({ token: z.string().min(1).max(200), password: newPassword });

const view = async (user: UserDoc) => ({
  id: user.id as string,
  name: user.name,
  email: user.email,
  role: user.role,
  plan: await getUserPlan(user._id),
});

export const authRoutes = Router();

authRoutes.post('/signup', authLimit, async (req, res) => {
  const { user, tokens } = await auth.signUp(signUpBody.parse(req.body));
  setSessionCookies(res, tokens);
  res.status(201).json({ user: await view(user) });
});

authRoutes.post('/login', authLimit, async (req, res) => {
  const { email, password } = logInBody.parse(req.body);
  const { user, tokens } = await auth.logIn(email, password);
  setSessionCookies(res, tokens);
  res.json({ user: await view(user) });
});

authRoutes.post('/refresh', async (req, res) => {
  const token = req.cookies[REFRESH_COOKIE];
  if (!token) throw sessionExpired();
  try {
    setSessionCookies(res, await rotate(token));
  } catch (err) {
    clearSessionCookies(res);
    throw err;
  }
  res.status(204).end();
});

authRoutes.post('/logout', async (req, res) => {
  const token = req.cookies[REFRESH_COOKIE];
  if (token) await endSession(token);
  clearSessionCookies(res);
  res.status(204).end();
});

authRoutes.post('/forgot-password', resetLimit, async (req, res) => {
  await auth.requestPasswordReset(forgotBody.parse(req.body).email);
  res.status(202).json({ message: 'If that account exists, a reset link is on its way.' });
});

authRoutes.post('/reset-password', authLimit, async (req, res) => {
  const { token, password } = resetBody.parse(req.body);
  await auth.resetPassword(token, password);
  clearSessionCookies(res);
  res.status(204).end();
});

authRoutes.get('/me', requireAuth, async (_req, res) => {
  res.json({ user: await view(res.locals.user) });
});
