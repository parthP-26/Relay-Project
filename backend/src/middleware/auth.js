import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UnauthorizedError } from '../utils/errors.js';
import { userRepository } from '../repositories/userRepository.js';

export function createAuthMiddleware({ users = userRepository } = {}) {
  return async function requireAuth(req, _res, next) {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing or invalid Authorization header');
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw new UnauthorizedError('Missing authentication token');
      }

      let payload;
      try {
        payload = jwt.verify(token, env.JWT_SECRET);
      } catch {
        throw new UnauthorizedError('Invalid or expired authentication token');
      }

      const user = await users.findPublicById(payload.sub);
      if (!user) {
        throw new UnauthorizedError('User account no longer exists');
      }

      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireAuth = createAuthMiddleware();
