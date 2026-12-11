import jwt from 'jsonwebtoken';

import { config } from '../config/env';
import { NotFoundError, UnauthorizedError, ValidationError } from './errors';

// Tokens are signed with HS256 and the secret from JWT_SECRET. verify() only accepts
// HS256, so a token that says alg "none" (or anything else) is rejected.
const ALGORITHM = 'HS256';
const TOKEN_LIFETIME = '1h';

// CampusHub has no real login yet (the client just has a "Signed in as" box), so this
// hands out a token for whatever userId is asked for. That's only OK for local dev, tests
// and the class demo deploy, so it is switched off in production unless
// ENABLE_DEMO_LOGIN=true. A real login (passwords or SSO) has to replace it before
// CampusHub is used for real, see docs/security-audit.md.
export function issueDevToken(userId: unknown): string {
  if (config.nodeEnv === 'production' && !config.enableDemoLogin) {
    // look like the route doesn't exist at all
    throw new NotFoundError('NOT_FOUND', 'Route not found.');
  }
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new ValidationError('VALIDATION_ERROR', 'userId is required and must be a non-empty string.');
  }

  return jwt.sign({}, config.jwtSecret, {
    algorithm: ALGORITHM,
    subject: userId,
    expiresIn: TOKEN_LIFETIME,
  });
}

// Checks a token and returns the user id inside it (the "sub" claim).
// Throws UnauthorizedError if it's missing, tampered with, expired or has no subject.
export function verifyToken(token: string): string {
  let payload: string | jwt.JwtPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: [ALGORITHM] });
  } catch {
    throw new UnauthorizedError('Invalid or expired token.');
  }

  if (typeof payload === 'string' || typeof payload.sub !== 'string' || payload.sub === '') {
    throw new UnauthorizedError('Invalid or expired token.');
  }
  return payload.sub;
}
