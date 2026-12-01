import mongoose from 'mongoose';

import { config } from './env';

// Without this, queries made while Mongo is down sit in a buffer for 10 seconds before
// failing. Turning it off makes them fail right away so the API returns a 500 quickly.
mongoose.set('bufferCommands', false);

// Second layer against NoSQL injection (after middleware/sanitize.ts): Mongoose wraps
// any object with a $ key that shows up in a query filter in $eq, so it's matched as a
// plain value instead of run as an operator. mongoose >= 9.11.4 is needed for this to
// apply properly (GHSA-gg4r-jv3p-qx3c, fixed by npm audit fix in Lab 10).
mongoose.set('sanitizeFilter', true);

// Connects to MongoDB. The server can still boot without it, we just log the failure
// so the health endpoint stays reachable during local development.
export async function connectDatabase(): Promise<void> {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 5000 });
}

export function getDatabaseState(): string {
  const states: Record<number, string> = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  const current = states[mongoose.connection.readyState];
  if (current === undefined) {
    return 'unknown';
  }
  return current;
}
