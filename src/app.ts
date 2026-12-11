import path from 'path';
import express, { Application, NextFunction, Request, Response } from 'express';

import { connectDatabase } from './config/database';
import { config } from './config/env';
import apiV1Router from './routes';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { sanitizeInput } from './middleware/sanitize';

const app: Application = express();

app.use(express.json());
// strips Mongo operators / prototype keys from the body, rejects polluted query strings
app.use(sanitizeInput);

app.use('/api/v1', apiV1Router);

// In the Docker image (and on Render) the API also serves the built React app, so the
// whole thing runs as one service on one URL and the client's relative /api/v1 calls
// just work. In local dev this is off and Vite serves the client instead.
if (config.clientDistDir !== undefined) {
  const clientDir = path.resolve(config.clientDistDir);
  app.use(express.static(clientDir));
  // any other GET that isn't an API call gets index.html (single page app)
  app.use((req: Request, res: Response, next: NextFunction): void => {
    if (req.method === 'GET' && !req.path.startsWith('/api/')) {
      res.sendFile(path.join(clientDir, 'index.html'));
      return;
    }
    next();
  });
}

app.use(notFoundHandler);
app.use(errorHandler);

// Connects to MongoDB using MONGO_URI from src/config. A failed connection is logged
// instead of thrown so the app still boots and /health can report the database state.
export async function initDatabase(): Promise<boolean> {
  try {
    await connectDatabase();
    console.log(`Connected to MongoDB (${config.nodeEnv})`);
    return true;
  } catch (error) {
    let message = 'unknown error';
    if (error instanceof Error) {
      message = error.message;
    }
    console.error(`MongoDB connection failed: ${message}`);
    return false;
  }
}

export default app;
