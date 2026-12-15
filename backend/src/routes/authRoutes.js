import { Router } from 'express';
import { authController as defaultController } from '../controllers/authController.js';
import { requireAuth as defaultRequireAuth } from '../middleware/auth.js';
import { loginRateLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema,
} from '../validators/authValidator.js';

export function createAuthRouter({
  controller = defaultController,
  requireAuth = defaultRequireAuth,
} = {}) {
  const router = Router();

  router.post('/register', validate({ body: registerSchema }), controller.register);
  router.post(
    '/login',
    loginRateLimiter,
    validate({ body: loginSchema }),
    controller.login
  );
  router.get('/me', requireAuth, controller.me);
  router.patch(
    '/me',
    requireAuth,
    validate({ body: updateProfileSchema }),
    controller.updateProfile
  );
  router.patch(
    '/password',
    requireAuth,
    validate({ body: changePasswordSchema }),
    controller.changePassword
  );
  router.post('/logout', requireAuth, controller.logout);

  return router;
}
