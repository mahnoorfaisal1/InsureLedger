import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { authRouter } from './routes/auth.js';
import { insurersRouter } from './routes/insurers.js';
import { vehiclesRouter } from './routes/vehicles.js';
import { claimsRouter } from './routes/claims.js';
import { verificationRouter } from './routes/verification.js';
import { evidenceRouter } from './routes/evidence.js';
import { chainRouter } from './routes/chain.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'insureledger-api', network: config.blockchainNetwork });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/insurers', insurersRouter);
  app.use('/api/vehicles', vehiclesRouter);
  app.use('/api/claims', claimsRouter);
  app.use('/api/verification', verificationRouter);
  app.use('/api/evidence', evidenceRouter);
  app.use('/api/chain', chainRouter);

  return app;
}
