import express from 'express';
import routes from './routes/index.js';
import { notFound } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

const app = express();

if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);

// CSV imports are bigger than normal requests, so this parser comes first and has a higher limit.
// body-parser skips a request that is already parsed, so the 100kb parser below ignores these.
app.use('/api/sales/import', express.json({ limit: '6mb' }));
app.use('/api/products/import', express.json({ limit: '6mb' }));
app.use(express.json({ limit: '100kb' }));
app.use('/api', routes);
app.use(notFound);      // runs only if no route matched
app.use(errorHandler);  // must be last

export default app;
