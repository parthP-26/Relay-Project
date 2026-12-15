import { query, withTransaction } from '../config/db.js';

export const endpointRepository = {
  async listByProject(projectId) {
    const endpointsRes = await query(
      `SELECT we.id, we.project_id AS "projectId", we.url, we.description,
              we.is_active AS "isActive", we.created_at AS "createdAt", we.updated_at AS "updatedAt",
              (SELECT COUNT(*)::int FROM deliveries d WHERE d.endpoint_id = we.id) AS "deliveriesCount"
       FROM webhook_endpoints we
       WHERE we.project_id = $1
       ORDER BY we.created_at DESC`,
      [projectId]
    );

    if (endpointsRes.rows.length === 0) return [];

    const endpointIds = endpointsRes.rows.map((e) => e.id);
    const subsRes = await query(
      `SELECT id, endpoint_id AS "endpointId", event_type AS "eventType", created_at AS "createdAt"
       FROM event_subscriptions
       WHERE endpoint_id = ANY($1::text[])
       ORDER BY created_at ASC`,
      [endpointIds]
    );

    const subsByEndpoint = new Map();
    for (const sub of subsRes.rows) {
      if (!subsByEndpoint.has(sub.endpointId)) subsByEndpoint.set(sub.endpointId, []);
      subsByEndpoint.get(sub.endpointId).push(sub);
    }

    return endpointsRes.rows.map((ep) => ({
      id: ep.id,
      projectId: ep.projectId,
      url: ep.url,
      description: ep.description,
      isActive: ep.isActive,
      createdAt: ep.createdAt,
      updatedAt: ep.updatedAt,
      subscriptions: subsByEndpoint.get(ep.id) || [],
      _count: { deliveries: ep.deliveriesCount },
    }));
  },

  async findByIdWithProject(endpointId) {
    const { rows } = await query(
      `SELECT we.id, we.project_id AS "projectId", we.url, we.description,
              we.signing_secret_encrypted AS "signingSecretEncrypted",
              we.is_active AS "isActive", we.created_at AS "createdAt", we.updated_at AS "updatedAt",
              p.id AS "pId", p.user_id AS "pUserId", p.name AS "pName", p.slug AS "pSlug"
       FROM webhook_endpoints we
       INNER JOIN projects p ON p.id = we.project_id
       WHERE we.id = $1`,
      [endpointId]
    );
    const row = rows[0];
    if (!row) return null;

    const subscriptions = await this.listSubscriptions(row.id);
    return {
      id: row.id,
      projectId: row.projectId,
      url: row.url,
      description: row.description,
      signingSecretEncrypted: row.signingSecretEncrypted,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      project: {
        id: row.pId,
        userId: row.pUserId,
        name: row.pName,
        slug: row.pSlug,
      },
      subscriptions,
    };
  },

  async findPublicById(endpointId) {
    const { rows } = await query(
      `SELECT id, project_id AS "projectId", url, description,
              is_active AS "isActive", created_at AS "createdAt", updated_at AS "updatedAt"
       FROM webhook_endpoints
       WHERE id = $1`,
      [endpointId]
    );
    const endpoint = rows[0];
    if (!endpoint) return null;

    const [subscriptions, deliveriesRes] = await Promise.all([
      this.listSubscriptions(endpointId),
      query(
        `SELECT d.id, d.event_id AS "eventId", d.status, d.attempt_count AS "attemptCount",
                d.last_status_code AS "lastStatusCode", d.last_error AS "lastError",
                d.last_attempt_at AS "lastAttemptAt", d.created_at AS "createdAt",
                e.id AS "eId", e.event_type AS "eType", e.created_at AS "eCreatedAt"
         FROM deliveries d
         INNER JOIN events e ON e.id = d.event_id
         WHERE d.endpoint_id = $1
         ORDER BY d.created_at DESC
         LIMIT 20`,
        [endpointId]
      ),
    ]);

    return {
      ...endpoint,
      subscriptions,
      deliveries: deliveriesRes.rows.map((d) => ({
        id: d.id,
        eventId: d.eventId,
        status: d.status,
        attemptCount: d.attemptCount,
        lastStatusCode: d.lastStatusCode,
        lastError: d.lastError,
        lastAttemptAt: d.lastAttemptAt,
        createdAt: d.createdAt,
        event: {
          id: d.eId,
          eventType: d.eType,
          createdAt: d.eCreatedAt,
        },
      })),
    };
  },

  async createWithSubscriptions({
    projectId,
    url,
    description,
    signingSecretEncrypted,
    isActive = true,
    eventTypes = [],
  }) {
    const uniqueEventTypes = [...new Set(eventTypes)];

    const endpointId = await withTransaction(async (client) => {
      const epRes = await client.query(
        `INSERT INTO webhook_endpoints (project_id, url, description, signing_secret_encrypted, is_active)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [projectId, url, description ?? null, signingSecretEncrypted, isActive]
      );
      const id = epRes.rows[0].id;

      for (const eventType of uniqueEventTypes) {
        await client.query(
          `INSERT INTO event_subscriptions (endpoint_id, event_type)
           VALUES ($1, $2)
           ON CONFLICT (endpoint_id, event_type) DO NOTHING`,
          [id, eventType]
        );
      }

      return id;
    });

    return this.findPublicById(endpointId);
  },

  async update(endpointId, data) {
    const sets = [];
    const params = [];
    let idx = 1;

    if (data.url !== undefined) {
      sets.push(`url = $${idx++}`);
      params.push(data.url);
    }
    if (data.description !== undefined) {
      sets.push(`description = $${idx++}`);
      params.push(data.description);
    }
    if (data.isActive !== undefined) {
      sets.push(`is_active = $${idx++}`);
      params.push(data.isActive);
    }

    sets.push('updated_at = NOW()');
    params.push(endpointId);

    await query(
      `UPDATE webhook_endpoints SET ${sets.join(', ')} WHERE id = $${idx}`,
      params
    );

    return this.findPublicById(endpointId);
  },

  async delete(endpointId) {
    const { rows } = await query(
      `DELETE FROM webhook_endpoints WHERE id = $1 RETURNING id`,
      [endpointId]
    );
    return rows[0] || null;
  },

  async listSubscriptions(endpointId) {
    const { rows } = await query(
      `SELECT id, endpoint_id AS "endpointId", event_type AS "eventType", created_at AS "createdAt"
       FROM event_subscriptions
       WHERE endpoint_id = $1
       ORDER BY created_at ASC`,
      [endpointId]
    );
    return rows;
  },

  async createSubscription({ endpointId, eventType }) {
    const { rows } = await query(
      `INSERT INTO event_subscriptions (endpoint_id, event_type)
       VALUES ($1, $2)
       RETURNING id, endpoint_id AS "endpointId", event_type AS "eventType", created_at AS "createdAt"`,
      [endpointId, eventType]
    );
    return rows[0];
  },

  async findSubscriptionWithProject(subscriptionId) {
    const { rows } = await query(
      `SELECT es.id, es.endpoint_id AS "endpointId", es.event_type AS "eventType",
              we.id AS "epId", we.project_id AS "epProjectId",
              p.id AS "pId", p.user_id AS "pUserId"
       FROM event_subscriptions es
       INNER JOIN webhook_endpoints we ON we.id = es.endpoint_id
       INNER JOIN projects p ON p.id = we.project_id
       WHERE es.id = $1`,
      [subscriptionId]
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      endpointId: row.endpointId,
      eventType: row.eventType,
      endpoint: {
        id: row.epId,
        projectId: row.epProjectId,
        project: {
          id: row.pId,
          userId: row.pUserId,
        },
      },
    };
  },

  async deleteSubscription(subscriptionId) {
    const { rows } = await query(
      `DELETE FROM event_subscriptions WHERE id = $1 RETURNING id`,
      [subscriptionId]
    );
    return rows[0] || null;
  },
};
