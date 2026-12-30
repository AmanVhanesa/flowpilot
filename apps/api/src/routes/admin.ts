import { Router } from 'express';
import { z } from 'zod';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import * as admin from '../services/admin.js';
import { objectId, page } from './params.js';

const updateBody = z.object({ disabled: z.boolean() });

export const adminRoutes = Router();
adminRoutes.use(requireAuth, requireAdmin);

adminRoutes.get('/users', async (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
  res.json(await admin.listUsers(search, page(req.query.page)));
});

adminRoutes.patch('/users/:id', async (req, res) => {
  await admin.setDisabled(res.locals.user, objectId(req.params.id), updateBody.parse(req.body).disabled);
  res.status(204).end();
});
