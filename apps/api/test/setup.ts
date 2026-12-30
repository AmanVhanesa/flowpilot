import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, inject } from 'vitest';
import { connectDb, disconnectDb } from '../src/db.js';

// Every test file gets its own database, so files can run in parallel.
beforeAll(async () => {
  const uri = new URL(inject('mongoUri'));
  uri.pathname = `/${randomUUID()}`;
  await connectDb(uri.href);
});

beforeEach(async () => {
  await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await disconnectDb();
});
