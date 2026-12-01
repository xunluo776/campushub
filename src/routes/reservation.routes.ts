import { Router } from 'express';

import {
  getUserReservations,
  patchCancelReservation,
  patchConfirmReservation,
  postReservation,
} from '../controllers/reservation.controller';
import {
  requireAuth,
  requireReservationOwner,
  requireSameUserInBody,
  requireSameUserParam,
} from '../middleware/auth';

// Mounted at /api/v1/reservations. Every route needs a valid JWT (requireAuth), and each
// one checks that the caller only touches their own reservations (IDOR fix, Lab 10).
const reservationRouter: Router = Router();

reservationRouter.post('/', requireAuth, requireSameUserInBody, postReservation);
reservationRouter.get('/user/:userId', requireAuth, requireSameUserParam, getUserReservations);
reservationRouter.patch('/:id/cancel', requireAuth, requireReservationOwner, patchCancelReservation);
reservationRouter.patch(
  '/:id/confirm',
  requireAuth,
  requireReservationOwner,
  patchConfirmReservation,
);

export default reservationRouter;
