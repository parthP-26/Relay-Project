import { query } from '../config/db.js';

export const userRepository = {
  async findByEmail(email) {
    const { rows } = await query(
      `SELECT id, email, password_hash AS "passwordHash", name,
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM users
       WHERE email = $1`,
      [email]
    );
    return rows[0] || null;
  },

  async findById(id) {
    const { rows } = await query(
      `SELECT id, email, password_hash AS "passwordHash", name,
              created_at AS "createdAt", updated_at AS "updatedAt"
       FROM users
       WHERE id = $1`,
      [id]
    );
    return rows[0] || null;
  },

  async findPublicById(id) {
    const { rows } = await query(
      `SELECT id, email, name, created_at AS "createdAt", updated_at AS "updatedAt"
       FROM users
       WHERE id = $1`,
      [id]
    );
    return rows[0] || null;
  },

  async create({ email, name, passwordHash }) {
    const { rows } = await query(
      `INSERT INTO users (email, name, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, email, name, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [email, name, passwordHash]
    );
    return rows[0];
  },

  async updateProfile(id, { name }) {
    const { rows } = await query(
      `UPDATE users
       SET name = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id, email, name, created_at AS "createdAt", updated_at AS "updatedAt"`,
      [name, id]
    );
    return rows[0] || null;
  },

  async updatePassword(id, passwordHash) {
    const { rows } = await query(
      `UPDATE users
       SET password_hash = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id`,
      [passwordHash, id]
    );
    return rows[0] || null;
  },
};
