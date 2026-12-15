import { authService as defaultAuthService } from '../services/authService.js';

export function createAuthController({ service = defaultAuthService } = {}) {
  return {
    async register(req, res, next) {
      try {
        const result = await service.register(req.body);
        res.status(201).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async login(req, res, next) {
      try {
        const result = await service.login(req.body);
        res.status(200).json({ success: true, data: result });
      } catch (err) {
        next(err);
      }
    },

    async me(req, res, next) {
      try {
        const user = await service.getProfile(req.user.id);
        res.status(200).json({ success: true, data: { user } });
      } catch (err) {
        next(err);
      }
    },

    async updateProfile(req, res, next) {
      try {
        const user = await service.updateProfile(req.user.id, req.body);
        res.status(200).json({ success: true, data: { user } });
      } catch (err) {
        next(err);
      }
    },

    async changePassword(req, res, next) {
      try {
        await service.changePassword(req.user.id, req.body);
        res.status(200).json({ success: true, message: 'Password updated successfully' });
      } catch (err) {
        next(err);
      }
    },

    async logout(_req, res) {
      // Stateless JWT logout; client clears token. Included for consistent session lifecycle.
      res.status(200).json({ success: true, message: 'Logged out successfully' });
    },
  };
}

export const authController = createAuthController();
