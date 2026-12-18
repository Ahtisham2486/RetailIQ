import express from 'express';
import routes from './routes/index.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();

if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

app.disable('x-powered-by');
app.use((req, res, next) => {
  req.requestId = req.get('x-request-id')?.slice(0, 128) || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  res.setHeader('X-Request-Id', req.requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
});

// CSV imports are bigger than normal requests, so this parser comes first and has a higher limit.
// body-parser skips a request that is already parsed, so the 100kb parser below ignores these.
app.use('/api/sales/import', express.json({ limit: '6mb' }));
app.use('/api/products/import', express.json({ limit: '6mb' }));
app.use('/api/inventory/import', express.json({ limit: '12mb' }));
app.use(express.json({ limit: '100kb' }));
app.use('/api', routes);
app.use(notFound);      // runs only if no route matched
app.use(errorHandler);  // must be last

export default app;
