import { Request, Response } from 'express';

import { DevTokenResponse } from '../../shared/types';
import { issueDevToken } from '../services/auth.service';

// POST /api/v1/auth/dev-token (dev/test only, 404 in production)
export async function postDevToken(req: Request, res: Response): Promise<void> {
  let userId: unknown = undefined;
  if (typeof req.body === 'object' && req.body !== null) {
    userId = (req.body as Record<string, unknown>).userId;
  }
  const payload: DevTokenResponse = { token: issueDevToken(userId) };
  res.status(200).json(payload);
}
