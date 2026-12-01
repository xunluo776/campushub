import { Router } from 'express';

import { postDevToken } from '../controllers/auth.controller';

// Mounted at /api/v1/auth.
const authRouter: Router = Router();

authRouter.post('/dev-token', postDevToken);

export default authRouter;
