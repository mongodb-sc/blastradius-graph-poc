import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { CLIENT_DIST, CLIENT_ORIGINS, HOST, PORT } from './config.js';
import { errorMessage, HttpError } from './errors.js';
import { graphRouter } from './routes/graph.js';
import { searchRouter } from './routes/search.js';
import { setupRouter } from './routes/setup.js';
import { graphOnlyRouter } from './routes/graphOnly.js';

const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: CLIENT_ORIGINS }));
app.use(express.json({ limit: '100kb' }));

app.use('/api/setup', setupRouter);
app.use('/api/search', searchRouter);
app.use('/api/graph', graphRouter);
app.use('/api/graph-only', graphOnlyRouter);
app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const status = err instanceof HttpError ? err.status : 500;
  const message = errorMessage(err);
  if (status >= 500) console.error(`[error] ${message}`);
  res.status(status).json({ error: message });
});

app.listen(PORT, HOST, () => {
  console.log(`Monica Blast Radius API listening on http://${HOST}:${PORT}`);
});
