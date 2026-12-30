import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { config } from './config.js';
import { checkOrigin } from './middleware/auth.js';
import { handleError, handleNotFound } from './middleware/errors.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { billingRoutes } from './routes/billing.js';
import { webhookRoutes } from './routes/webhooks.js';
import { websiteRoutes } from './routes/websites.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.TRUST_PROXY);
  app.use(helmet());

  app.get('/healthz', (_req, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ ok });
  });

  app.use('/api/webhooks', webhookRoutes);

  app.use(checkOrigin, express.json({ limit: '50kb' }), cookieParser());
  app.use('/api/auth', authRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', websiteRoutes);

  app.use(handleNotFound);
  app.use(handleError);
  return app;
}
