import { query, withTransaction } from '../config/db.js';

export const eventRepository = {
  async findByIdempotencyKey(projectId, idempotencyKey) {
    const { rows } = await query(
      `SELECT id, project_id AS "projectId", event_type AS "eventType",
              payload, idempotency_key AS "idempotencyKey", created_at AS "createdAt"
       FROM events
       WHERE project_id = $1 AND idempotency_key = $2`,
      [projectId, idempotencyKey]
    );
    return rows[0] || null;
  },

  async createWithDeliveries({
    projectId,
    eventType,
    payload,
    idempotencyKey = null,
    maxAttempts = 6,
  }) {
    if (idempotencyKey) {
      const existing = await this.findByIdempotencyKey(projectId, idempotencyKey);
      if (existing) {
        return { event: existing, deliveries: [], deduplicated: true };
      }
    }

    try {
      return await withTransaction(async (client) => {
        const eventRes = await client.query(
          `INSERT INTO events (project_id, event_type, payload, idempotency_key)
           VALUES ($1, $2, $3::jsonb, $4)
           RETURNING id, project_id AS "projectId", event_type AS "eventType",
                     payload, idempotency_key AS "idempotencyKey", created_at AS "createdAt"`,
          [projectId, eventType, JSON.stringify(payload), idempotencyKey]
        );
        const event = eventRes.rows[0];

        if (idempotencyKey) {
          const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
          await client.query(
            `INSERT INTO idempotency_records (project_id, scope, idempotency_key, resource_id, expires_at)
             VALUES ($1, 'INGESTION', $2, $3, $4)`,
            [projectId, idempotencyKey, event.id, expiresAt]
          );
        }

        const endpointsRes = await client.query(
          `SELECT DISTINCT we.id
           FROM webhook_endpoints we
           INNER JOIN event_subscriptions es ON es.endpoint_id = we.id
           WHERE we.project_id = $1
             AND we.is_active = TRUE
             AND es.event_type IN ($2, '*')`,
          [projectId, eventType]
        );

        const deliveries = [];
        for (const row of endpointsRes.rows) {
          const delRes = await client.query(
            `INSERT INTO deliveries (project_id, event_id, endpoint_id, status, attempt_count, max_attempts)
             VALUES ($1, $2, $3, 'PENDING', 0, $4)
             RETURNING id, project_id AS "projectId", event_id AS "eventId",
                       endpoint_id AS "endpointId", status, attempt_count AS "attemptCount",
                       max_attempts AS "maxAttempts", created_at AS "createdAt"`,
            [projectId, event.id, row.id, maxAttempts]
          );
          deliveries.push(delRes.rows[0]);
        }

        return { event, deliveries, deduplicated: false };
      });
    } catch (err) {
      // Handle race condition on concurrent duplicate idempotency key (PostgreSQL 23505)
      if (err?.code === '23505' && idempotencyKey) {
        const existing = await this.findByIdempotencyKey(projectId, idempotencyKey);
        if (existing) {
          return { event: existing, deliveries: [], deduplicated: true };
        }
      }
      throw err;
    }
  },

  async listByProject(projectId, { eventType, search, from, to, page = 1, limit = 20 }) {
    const conditions = ['e.project_id = $1'];
    const params = [projectId];
    let idx = 2;

    if (eventType) {
      conditions.push(`e.event_type = $${idx++}`);
      params.push(eventType);
    }
    if (search) {
      conditions.push(`(e.id ILIKE $${idx} OR e.event_type ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }
    if (from) {
      conditions.push(`e.created_at >= $${idx++}`);
      params.push(new Date(from));
    }
    if (to) {
      conditions.push(`e.created_at <= $${idx++}`);
      params.push(new Date(to));
    }

    const whereSql = conditions.join(' AND ');
    const offset = (page - 1) * limit;

    const countRes = await query(
      `SELECT COUNT(*)::int AS total FROM events e WHERE ${whereSql}`,
      params
    );
    const total = countRes.rows[0]?.total || 0;

    const itemsRes = await query(
      `SELECT e.id, e.project_id AS "projectId", e.event_type AS "eventType",
              e.payload, e.idempotency_key AS "idempotencyKey", e.created_at AS "createdAt",
              (SELECT COUNT(*)::int FROM deliveries d WHERE d.event_id = e.id) AS "deliveriesCount"
       FROM events e
       WHERE ${whereSql}
       ORDER BY e.created_at DESC
       LIMIT $${idx++} OFFSET $${idx}`,
      [...params, limit, offset]
    );

    return {
      items: itemsRes.rows.map((r) => ({
        id: r.id,
        projectId: r.projectId,
        eventType: r.eventType,
        payload: r.payload,
        idempotencyKey: r.idempotencyKey,
        createdAt: r.createdAt,
        _count: { deliveries: r.deliveriesCount },
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  },

  async findByIdInProject(eventId, projectId) {
    const eventRes = await query(
      `SELECT id, project_id AS "projectId", event_type AS "eventType",
              payload, idempotency_key AS "idempotencyKey", created_at AS "createdAt"
       FROM events
       WHERE id = $1 AND project_id = $2`,
      [eventId, projectId]
    );
    const event = eventRes.rows[0];
    if (!event) return null;

    const deliveriesRes = await query(
      `SELECT d.id, d.status, d.attempt_count AS "attemptCount",
              d.last_status_code AS "lastStatusCode", d.created_at AS "createdAt",
              we.id AS "epId", we.url AS "epUrl", we.description AS "epDescription",
              we.is_active AS "epIsActive"
       FROM deliveries d
       INNER JOIN webhook_endpoints we ON we.id = d.endpoint_id
       WHERE d.event_id = $1
       ORDER BY d.created_at DESC`,
      [event.id]
    );

    return {
      ...event,
      deliveries: deliveriesRes.rows.map((d) => ({
        id: d.id,
        status: d.status,
        attemptCount: d.attemptCount,
        lastStatusCode: d.lastStatusCode,
        createdAt: d.createdAt,
        endpoint: {
          id: d.epId,
          url: d.epUrl,
          description: d.epDescription,
          isActive: d.epIsActive,
        },
      })),
    };
  },
};
