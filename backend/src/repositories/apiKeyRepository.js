import { query, withTransaction } from '../config/db.js';

const PUBLIC_KEY_COLS = `
  id,
  project_id AS "projectId",
  name,
  key_prefix AS "keyPrefix",
  last_used_at AS "lastUsedAt",
  revoked_at AS "revokedAt",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

export const apiKeyRepository = {
  async listByProject(projectId) {
    const { rows } = await query(
      `SELECT ${PUBLIC_KEY_COLS}
       FROM api_keys
       WHERE project_id = $1
       ORDER BY created_at DESC`,
      [projectId]
    );
    return rows;
  },

  async findByIdInProject(keyId, projectId) {
    const { rows } = await query(
      `SELECT ${PUBLIC_KEY_COLS}
       FROM api_keys
       WHERE id = $1 AND project_id = $2`,
      [keyId, projectId]
    );
    return rows[0] || null;
  },

  async findActiveByHash(keyHash) {
    const { rows } = await query(
      `SELECT k.id, k.project_id AS "projectId", k.name, k.key_prefix AS "keyPrefix",
              k.key_hash AS "keyHash", k.last_used_at AS "lastUsedAt",
              k.revoked_at AS "revokedAt", k.created_at AS "createdAt",
              p.id AS "pId", p.user_id AS "pUserId", p.name AS "pName", p.slug AS "pSlug"
       FROM api_keys k
       INNER JOIN projects p ON p.id = k.project_id
       WHERE k.key_hash = $1`,
      [keyHash]
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      projectId: row.projectId,
      name: row.name,
      keyPrefix: row.keyPrefix,
      keyHash: row.keyHash,
      lastUsedAt: row.lastUsedAt,
      revokedAt: row.revokedAt,
      createdAt: row.createdAt,
      project: {
        id: row.pId,
        userId: row.pUserId,
        name: row.pName,
        slug: row.pSlug,
      },
    };
  },

  async create({ projectId, name, keyPrefix, keyHash }) {
    const { rows } = await query(
      `INSERT INTO api_keys (project_id, name, key_prefix, key_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING ${PUBLIC_KEY_COLS}`,
      [projectId, name, keyPrefix, keyHash]
    );
    return rows[0];
  },

  async revoke(keyId) {
    const { rows } = await query(
      `UPDATE api_keys
       SET revoked_at = NOW(), updated_at = NOW()
       WHERE id = $1
       RETURNING ${PUBLIC_KEY_COLS}`,
      [keyId]
    );
    return rows[0] || null;
  },

  async regenerate({ oldKeyId, projectId, name, keyPrefix, keyHash }) {
    return withTransaction(async (client) => {
      await client.query(
        `UPDATE api_keys SET revoked_at = NOW(), updated_at = NOW() WHERE id = $1`,
        [oldKeyId]
      );
      const { rows } = await client.query(
        `INSERT INTO api_keys (project_id, name, key_prefix, key_hash)
         VALUES ($1, $2, $3, $4)
         RETURNING ${PUBLIC_KEY_COLS}`,
        [projectId, name, keyPrefix, keyHash]
      );
      return rows[0];
    });
  },

  async touchLastUsed(keyId) {
    await query(`UPDATE api_keys SET last_used_at = NOW() WHERE id = $1`, [keyId]);
  },
};
