import { NextFunction, Request, Response } from 'express';

import { ValidationError } from '../services/errors';

// Input sanitization (Lab 10, OWASP A03 Injection). Runs on every request before the
// routes.
//
// Body: removes any key that starts with "$" (Mongo operators like $ne, $gt, $where),
// contains a "." (nested path tricks), or is __proto__ / constructor / prototype
// (prototype pollution), at any depth. So {"userId": {"$ne": null}} reaches the service
// as {"userId": {}}, and the service's type checks reject it with a 400.
//
// Query string: Express 5 makes req.query read-only, so it can't be cleaned in place.
// Instead a bad query is rejected with a 400: operator/prototype keys, and repeated
// parameters like ?type=ROOM&type=LAB (HTTP parameter pollution).
//
// express-mongo-sanitize isn't used because it writes to req.query, which breaks on
// Express 5.

const PROTOTYPE_KEYS = ['__proto__', 'constructor', 'prototype'];

function isDangerousKey(key: string): boolean {
  return key.startsWith('$') || key.includes('.') || PROTOTYPE_KEYS.includes(key);
}

// Returns a copy of value with the dangerous keys removed.
export function stripDangerousKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    const cleanedItems: unknown[] = [];
    for (const item of value) {
      cleanedItems.push(stripDangerousKeys(item));
    }
    return cleanedItems;
  }

  if (typeof value === 'object' && value !== null) {
    // Object.entries only sees own keys, and Object.fromEntries never touches the
    // prototype, so building the copy this way is safe even for odd keys.
    const keptEntries: [string, unknown][] = [];
    for (const [key, child] of Object.entries(value)) {
      if (!isDangerousKey(key)) {
        keptEntries.push([key, stripDangerousKeys(child)]);
      }
    }
    return Object.fromEntries(keptEntries);
  }

  return value;
}

function checkQuery(query: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(query)) {
    if (isDangerousKey(key) || key.includes('[')) {
      throw new ValidationError('VALIDATION_ERROR', `Query parameter "${key}" is not allowed.`);
    }
    if (typeof value !== 'string') {
      // an array means the parameter was sent more than once
      throw new ValidationError(
        'VALIDATION_ERROR',
        `Query parameter "${key}" must be sent only once.`,
      );
    }
  }
}

export function sanitizeInput(req: Request, _res: Response, next: NextFunction): void {
  if (req.body !== undefined) {
    req.body = stripDangerousKeys(req.body);
  }
  checkQuery(req.query as Record<string, unknown>);
  next();
}
