import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { userRepository } from '../repositories/userRepository.js';
import { ConflictError, UnauthorizedError, ValidationError } from '../utils/errors.js';

const BCRYPT_ROUNDS = 12;
// Pre-computed dummy hash so missing-user logins still spend bcrypt work time (reduces email enumeration timing leak)
const DUMMY_PASSWORD_HASH =
  '$2b$12$C6UzMDM.H6dfI/f/IKxGhu6/J5m7r5M6f5bQ3yU2Q9P2bX4w1uW6K';

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

export function createAuthService({ users = userRepository } = {}) {
  return {
    async register({ name, email, password }) {
      const normalizedEmail = email.trim().toLowerCase();
      const existing = await users.findByEmail(normalizedEmail);
      if (existing) {
        throw new ConflictError(
          'Unable to register with the provided email address',
          'EMAIL_ALREADY_IN_USE'
        );
      }

      const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
      const user = await users.create({
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
      });

      const token = signToken(user);
      return { user, token };
    },

    async login({ email, password }) {
      const normalizedEmail = email.trim().toLowerCase();
      const user = await users.findByEmail(normalizedEmail);

      const hashToCompare = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
      const isMatch = await bcrypt.compare(password, hashToCompare);

      if (!user || !isMatch) {
        throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
      }

      const publicUser = {
        id: user.id,
        email: user.email,
        name: user.name,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      };
      const token = signToken(publicUser);
      return { user: publicUser, token };
    },

    async getProfile(userId) {
      const user = await users.findPublicById(userId);
      if (!user) {
        throw new UnauthorizedError('User not found');
      }
      return user;
    },

    async updateProfile(userId, { name }) {
      return users.updateProfile(userId, { name: name.trim() });
    },

    async changePassword(userId, { currentPassword, newPassword }) {
      if (currentPassword === newPassword) {
        throw new ValidationError('New password must be different from current password');
      }

      const user = await users.findById(userId);
      if (!user) {
        throw new UnauthorizedError('User not found');
      }

      const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!isValid) {
        throw new UnauthorizedError('Current password is incorrect', 'INVALID_PASSWORD');
      }

      const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
      await users.updatePassword(userId, newHash);
      return { updated: true };
    },
  };
}

export const authService = createAuthService();
