import { NextFunction, Request, Response } from 'express';

import { verifyToken } from '../services/auth.service';
import { ForbiddenError, UnauthorizedError } from '../services/errors';
import { getReservationOwner } from '../services/reservation.service';

// Authorization for the reservation routes (Lab 10, OWASP A01 Broken Access Control).
// requireAuth checks the JWT and remembers who the caller is. The other three make sure
// that user is only reading or changing their own bookings, which closes the IDOR where
// anyone could cancel any reservation just by knowing its id.

const BEARER_PREFIX = 'Bearer ';

// The user id requireAuth stored for this request.
export function getAuthUserId(res: Response): string {
  const userId: unknown = res.locals.authUserId;
  if (typeof userId !== 'string') {
    // a route forgot to put requireAuth in front of this
    throw new UnauthorizedError('Authentication required.');
  }
  return userId;
}

// Needs "Authorization: Bearer <jwt>". Stores the token's user id in res.locals.
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith(BEARER_PREFIX)) {
    throw new UnauthorizedError('Authentication required.');
  }
  const token = header.slice(BEARER_PREFIX.length).trim();
  if (token.length === 0) {
    throw new UnauthorizedError('Authentication required.');
  }

  res.locals.authUserId = verifyToken(token);
  next();
}

// For /reservations/:id/cancel and /confirm: the token's user must own the reservation.
// A bad id or unknown reservation still gives 400/404 from getReservationOwner.
export async function requireReservationOwner(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const ownerId = await getReservationOwner(req.params.id);
  if (ownerId !== getAuthUserId(res)) {
    throw new ForbiddenError('You can only change your own reservations.');
  }
  next();
}

// For GET /reservations/user/:userId: you can only list your own bookings.
export function requireSameUserParam(req: Request, res: Response, next: NextFunction): void {
  if (req.params.userId !== getAuthUserId(res)) {
    throw new ForbiddenError('You can only view your own reservations.');
  }
  next();
}

// For POST /reservations: you can't book in someone else's name. A missing or non-string
// userId is left for the service to reject with a 400.
export function requireSameUserInBody(req: Request, res: Response, next: NextFunction): void {
  const body: unknown = req.body;
  if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
    const userId = (body as Record<string, unknown>).userId;
    if (typeof userId === 'string' && userId !== getAuthUserId(res)) {
      throw new ForbiddenError('You can only create reservations for yourself.');
    }
  }
  next();
}
