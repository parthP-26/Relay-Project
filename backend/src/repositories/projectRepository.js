import { query } from '../config/db.js';

function mapProjectRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    slug: row.slug,
    description: row.description,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    _count: {
      apiKeys: row.apiKeysCount ?? 0,
      endpoints: row.endpointsCount ?? 0,
      events: row.eventsCount ?? 0,
      deliveries: row.deliveriesCount ?? 0,
    },
  };
}

export const projectRepository = {
  async listByUser(userId) {
    const { rows } = await query(
      `SELECT p.id, p.user_id AS "userId", p.name, p.slug, p.description,
              p.created_at AS "createdAt", p.updated_at AS "updatedAt",
              (SELECT COUNT(*)::int FROM api_keys k WHERE k.project_id = p.id AND k.revoked_at IS NULL) AS "apiKeysCount",
              (SELECT COUNT(*)::int FROM webhook_endpoints w WHERE w.project_id = p.id) AS "endpointsCount",
              (SELECT COUNT(*)::int FROM events e WHERE e.project_id = p.id) AS "eventsCount",
              (SELECT COUNT(*)::int FROM deliveries d WHERE d.project_id = p.id) AS "deliveriesCount"
       FROM projects p
       WHERE p.user_id = $1
       ORDER BY p.created_at DESC`,
      [userId]
    );
    return rows.map(mapProjectRow);
  },

  async findOwnedById(projectId, userId) {
    const { rows } = await query(
      `SELECT p.id, p.user_id AS "userId", p.name, p.slug, p.description,
              p.created_at AS "createdAt", p.updated_at AS "updatedAt",
              (SELECT COUNT(*)::int FROM api_keys k WHERE k.project_id = p.id AND k.revoked_at IS NULL) AS "apiKeysCount",
              (SELECT COUNT(*)::int FROM webhook_endpoints w WHERE w.project_id = p.id) AS "endpointsCount",
              (SELECT COUNT(*)::int FROM events e WHERE e.project_id = p.id) AS "eventsCount",
              (SELECT COUNT(*)::int FROM deliveries d WHERE d.project_id = p.id) AS "deliveriesCount"
       FROM projects p
       WHERE p.id = $1 AND p.user_id = $2`,
      [projectId, userId]
    );
    return mapProjectRow(rows[0]);
  },

  async create({ userId, name, slug, description }) {
    const { rows } = await query(
      `INSERT INTO projects (user_id, name, slug, description)
       VALUES ($1, $2, $3, $4)
       RETURNING id, user_id AS "userId", name, slug, description,
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      [userId, name, slug, description ?? null]
    );
    return rows[0];
  },

  async updateOwned(projectId, data) {
    const sets = [];
    const params = [];
    let idx = 1;

    if (data.name !== undefined) {
      sets.push(`name = $${idx++}`);
      params.push(data.name);
    }
    if (data.description !== undefined) {
      sets.push(`description = $${idx++}`);
      params.push(data.description);
    }

    sets.push('updated_at = NOW()');
    params.push(projectId);

    const { rows } = await query(
      `UPDATE projects
       SET ${sets.join(', ')}
       WHERE id = $${idx}
       RETURNING id, user_id AS "userId", name, slug, description,
                 created_at AS "createdAt", updated_at AS "updatedAt"`,
      params
    );
    return rows[0] || null;
  },

  async deleteOwned(projectId) {
    const { rows } = await query(
      `DELETE FROM projects WHERE id = $1 RETURNING id`,
      [projectId]
    );
    return rows[0] || null;
  },
};
