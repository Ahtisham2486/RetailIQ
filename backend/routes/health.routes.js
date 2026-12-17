import { Router } from 'express';
import mongoose from 'mongoose';

const router = Router();

router.get('/', (req, res) => res.json({
  success: true,
  data: {
    status: mongoose.connection.readyState === 1 ? 'ok' : 'degraded',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  },
}));

router.get('/details', async (req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;
  let ml = { status: 'unknown' };
  const mlUrl = process.env.ML_SERVICE_URL;

  if (mlUrl) {
    try {
      const response = await fetch(`${mlUrl.replace(/\/$/, '')}/health`, { signal: AbortSignal.timeout(2500) });
      ml = { status: response.ok ? 'connected' : 'degraded', httpStatus: response.status };
    } catch {
      ml = { status: 'unreachable' };
    }
  }

  const status = databaseConnected && ml.status === 'connected' ? 'ok'
    : databaseConnected ? 'degraded' : 'down';
  res.json({
    success: true,
    data: {
      status,
      database: databaseConnected ? 'connected' : 'disconnected',
      ml,
      uptimeSeconds: Math.round(process.uptime()),
    },
  });
});

export default router;
