import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import * as mailer from '../src/email/send.js';
import { RefreshToken } from '../src/models/RefreshToken.js';
import { User } from '../src/models/User.js';
import { REUSE_GRACE_MS } from '../src/services/tokens.js';
import { app, makeAdmin, PASSWORD, signUp } from './helpers.js';

const cookieFrom = (res: request.Response, name: string) =>
  (res.get('Set-Cookie') ?? []).find((c) => c.startsWith(`${name}=`))?.split(';')[0] ?? '';

const logIn = (password = PASSWORD) =>
  request(app).post('/api/auth/login').send({ email: 'user@example.com', password });

const refresh = (cookie: string) => request(app).post('/api/auth/refresh').set('Cookie', cookie);

describe('sign up and log in', () => {
  it('stores an argon2 hash and never returns it', async () => {
    await signUp();
    const user = await User.findOne().select('+passwordHash');
    expect(user!.passwordHash).toMatch(/^\$argon2id\$/);
    const res = await logIn().expect(200);
    expect(JSON.stringify(res.body)).not.toContain('argon2');
  });

  it('treats email as case-insensitive and unique', async () => {
    await signUp('user@example.com');
    const body = { name: 'Other', email: 'USER@example.com', password: PASSWORD };
    const res = await request(app).post('/api/auth/signup').send(body).expect(409);
    expect(res.body.error.code).toBe('email_taken');
  });

  it('answers the same for a wrong password and an unknown account', async () => {
    const unknown = await logIn().expect(401);
    await signUp();
    const wrong = await logIn('wrong password').expect(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('refuses operators in place of strings', async () => {
    await signUp();
    await request(app).post('/api/auth/login').send({ email: { $gt: '' }, password: { $gt: '' } }).expect(400);
  });

  it('blocks writes from another origin', async () => {
    const { client } = await signUp();
    await client.post('/api/auth/logout').set('Origin', 'https://evil.example').expect(403);
  });
});

describe('refresh tokens', () => {
  it('rotates on every use', async () => {
    await signUp();
    const first = cookieFrom(await logIn(), 'fp_refresh');
    const second = cookieFrom(await refresh(first).expect(204), 'fp_refresh');
    expect(second).not.toBe(first);
    await refresh(second).expect(204);
  });

  it('tolerates two tabs refreshing at the same time', async () => {
    await signUp();
    const cookie = cookieFrom(await logIn(), 'fp_refresh');
    const results = await Promise.all([refresh(cookie), refresh(cookie)]);
    expect(results.map((r) => r.status)).toEqual([204, 204]);
  });

  it('ends the whole session when an old token is replayed later', async () => {
    await signUp();
    const stolen = cookieFrom(await logIn(), 'fp_refresh');
    const current = cookieFrom(await refresh(stolen), 'fp_refresh');
    await RefreshToken.updateMany(
      { rotatedAt: { $ne: null } },
      { rotatedAt: new Date(Date.now() - REUSE_GRACE_MS - 1) },
    );
    await refresh(stolen).expect(401);
    await refresh(current).expect(401);
  });

  it('is revoked by logout', async () => {
    await signUp();
    const cookie = cookieFrom(await logIn(), 'fp_refresh');
    await request(app).post('/api/auth/logout').set('Cookie', cookie).expect(204);
    await refresh(cookie).expect(401);
  });
});

describe('password reset', () => {
  it('works once, ends other sessions and says nothing about unknown accounts', async () => {
    const send = vi.spyOn(mailer, 'sendEmail');
    await signUp();
    const session = cookieFrom(await logIn(), 'fp_refresh');

    await request(app).post('/api/auth/forgot-password').send({ email: 'nobody@example.com' }).expect(202);
    expect(send).not.toHaveBeenCalled();
    await request(app).post('/api/auth/forgot-password').send({ email: 'user@example.com' }).expect(202);
    const token = /token=(\S+)/.exec(send.mock.calls[0]![0].text)![1];

    const body = { token, password: 'a brand new password' };
    await request(app).post('/api/auth/reset-password').send(body).expect(204);
    await request(app).post('/api/auth/reset-password').send(body).expect(400);
    await refresh(session).expect(401);
    await logIn().expect(401);
    await logIn('a brand new password').expect(200);
  });
});

describe('admin', () => {
  it('is closed to normal users', async () => {
    const { client } = await signUp();
    await client.get('/api/admin/users').expect(403);
  });

  it('disables an account with immediate effect, but not its own', async () => {
    const admin = await signUp('admin@example.com');
    await makeAdmin('admin@example.com');
    const user = await signUp();

    const list = await admin.client.get('/api/admin/users?search=user@').expect(200);
    expect(list.body.users).toHaveLength(1);

    await admin.client.patch(`/api/admin/users/${user.userId}`).send({ disabled: true }).expect(204);
    await user.client.get('/api/auth/me').expect(403);
    await logIn().expect(403);
    await admin.client.patch(`/api/admin/users/${admin.userId}`).send({ disabled: true }).expect(409);
  });
});
