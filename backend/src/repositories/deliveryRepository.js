import { query, withTransaction } from '../config/db.js';

export const deliveryRepository = {
  async createSingle({ projectId, eventId, endpointId, maxAttempts = 6 }) {
    const { rows } = await query(
      `INSERT INTO deliveries (project_id, event_id, endpoint_id, status, attempt_count, max_attempts)
       VALUES ($1, $2, $3, 'PENDING', 0, $4)
       RETURNING id, project_id AS "projectId", event_id AS "eventId",
                 endpoint_id AS "endpointId", status, attempt_count AS "attemptCount",
                 max_attempts AS "maxAttempts", created_at AS "createdAt"`,
      [projectId, eventId, endpointId, maxAttempts]
    );
    return rows[0];
  },

  async findByIdWithDetails(deliveryId) {
    const { rows } = await query(
      `SELECT d.id, d.project_id AS "projectId", d.event_id AS "eventId",
              d.endpoint_id AS "endpointId", d.status, d.attempt_count AS "attemptCount",
              d.max_attempts AS "maxAttempts", d.next_retry_at AS "nextRetryAt",
              d.last_status_code AS "lastStatusCode", d.last_error AS "lastError",
              d.last_attempt_at AS "lastAttemptAt", d.completed_at AS "completedAt",
              d.created_at AS "createdAt", d.updated_at AS "updatedAt",
              p.user_id AS "pUserId", p.name AS "pName",
              e.event_type AS "eType", e.payload AS "ePayload", e.created_at AS "eCreatedAt",
              we.url AS "epUrl", we.description AS "epDescription", we.is_active AS "epIsActive"
       FROM deliveries d
       INNER JOIN projects p ON p.id = d.project_id
       INNER JOIN events e ON e.id = d.event_id
       INNER JOIN webhook_endpoints we ON we.id = d.endpoint_id
       WHERE d.id = $1`,
      [deliveryId]
    );
    const row = rows[0];
    if (!row) return null;

    const attemptsRes = await query(
      `SELECT id, delivery_id AS "deliveryId", attempt_number AS "attemptNumber",
              request_headers AS "requestHeaders", response_status_code AS "responseStatusCode",
              response_time_ms AS "responseTimeMs", response_body_snippet AS "responseBodySnippet",
              error_message AS "errorMessage", created_at AS "createdAt"
       FROM delivery_attempts
       WHERE delivery_id = $1
       ORDER BY attempt_number ASC`,
      [deliveryId]
    );

    return {
      id: row.id,
      projectId: row.projectId,
      eventId: row.eventId,
      endpointId: row.endpointId,
      status: row.status,
      attemptCount: row.attemptCount,
      maxAttempts: row.maxAttempts,
      nextRetryAt: row.nextRetryAt,
      lastStatusCode: row.lastStatusCode,
      lastError: row.lastError,
      lastAttemptAt: row.lastAttemptAt,
      completedAt: row.completedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      project: {
        id: row.projectId,
        userId: row.pUserId,
        name: row.pName,
      },
      event: {
        id: row.eventId,
        eventType: row.eType,
        payload: row.ePayload,
        createdAt: row.eCreatedAt,
      },
      endpoint: {
        id: row.endpointId,
        projectId: row.projectId,
        url: row.epUrl,
        description: row.epDescription,
        isActive: row.epIsActive,
      },
      attempts: attemptsRes.rows,
    };
  },

  async findByIdForWorker(deliveryId) {
    const { rows } = await query(
      `SELECT d.id, d.project_id AS "projectId", d.event_id AS "eventId",
              d.endpoint_id AS "endpointId", d.status, d.attempt_count AS "attemptCount",
              d.max_attempts AS "maxAttempts",
              e.event_type AS "eType", e.payload AS "ePayload", e.created_at AS "eCreatedAt",
              we.url AS "epUrl", we.is_active AS "epIsActive",
              we.signing_secret_encrypted AS "epSecret"
       FROM deliveries d
       INNER JOIN events e ON e.id = d.event_id
       INNER JOIN webhook_endpoints we ON we.id = d.endpoint_id
       WHERE d.id = $1`,
      [deliveryId]
    );
    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      projectId: row.projectId,
      eventId: row.eventId,
      endpointId: row.endpointId,
      status: row.status,
      attemptCount: row.attemptCount,
      maxAttempts: row.maxAttempts,
      event: {
        id: row.eventId,
        eventType: row.eType,
        payload: row.ePayload,
        createdAt: row.eCreatedAt,
      },
      endpoint: {
        id: row.endpointId,
        url: row.epUrl,
        isActive: row.epIsActive,
        signingSecretEncrypted: row.epSecret,
      },
    };
  },

  async listByProject(
    projectId,
    { eventId, eventType, status, endpointId, from, to, page = 1, limit = 20 }
  ) {
    const conditions = ['d.project_id = $1'];
    const params = [projectId];
    let idx = 2;

    if (eventId) {
      conditions.push(`d.event_id ILIKE $${idx++}`);
      params.push(`%${eventId}%`);
    }
    if (status) {
      conditions.push(`d.status = $${idx++}`);
      params.push(status);
    }
    if (endpointId) {
      conditions.push(`d.endpoint_id = $${idx++}`);
      params.push(endpointId);
    }
    if (eventType) {
      conditions.push(`e.event_type = $${idx++}`);
      params.push(eventType);
    }
    if (from) {
      conditions.push(`d.created_at >= $${idx++}`);
      params.push(new Date(from));
    }
    if (to) {
      conditions.push(`d.created_at <= $${idx++}`);
      params.push(new Date(to));
    }

    const whereSql = conditions.join(' AND ');
    const offset = (page - 1) * limit;

    const countRes = await query(
      `SELECT COUNT(*)::int AS total
       FROM deliveries d
       INNER JOIN events e ON e.id = d.event_id
       WHERE ${whereSql}`,
      params
    );
    const total = countRes.rows[0]?.total || 0;

    const itemsRes = await query(
      `SELECT d.id, d.project_id AS "projectId", d.event_id AS "eventId",
              d.endpoint_id AS "endpointId", d.status, d.attempt_count AS "attemptCount",
              d.max_attempts AS "maxAttempts", d.last_status_code AS "lastStatusCode",
              d.last_error AS "lastError", d.last_attempt_at AS "lastAttemptAt",
              d.created_at AS "createdAt",
              e.event_type AS "eType", e.created_at AS "eCreatedAt",
              we.url AS "epUrl", we.description AS "epDescription", we.is_active AS "epIsActive"
       FROM deliveries d
       INNER JOIN events e ON e.id = d.event_id
       INNER JOIN webhook_endpoints we ON we.id = d.endpoint_id
       WHERE ${whereSql}
       ORDER BY d.created_at DESC
       LIMIT $${idx++} OFFSET $${idx}`,
      [...params, limit, offset]
    );

    return {
      items: itemsRes.rows.map((r) => ({
        id: r.id,
        projectId: r.projectId,
        eventId: r.eventId,
        endpointId: r.endpointId,
        status: r.status,
        attemptCount: r.attemptCount,
        maxAttempts: r.maxAttempts,
        lastStatusCode: r.lastStatusCode,
        lastError: r.lastError,
        lastAttemptAt: r.lastAttemptAt,
        createdAt: r.createdAt,
        event: {
          id: r.eventId,
          eventType: r.eType,
          createdAt: r.eCreatedAt,
        },
        endpoint: {
          id: r.endpointId,
          url: r.epUrl,
          description: r.epDescription,
          isActive: r.epIsActive,
        },
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  },

  async recordAttemptAndUpdate({
    deliveryId,
    attemptNumber,
    requestHeaders,
    responseStatusCode,
    responseTimeMs,
    responseBodySnippet,
    errorMessage,
    nextStatus,
    nextRetryAt,
    completedAt,
  }) {
    return withTransaction(async (client) => {
      const attemptRes = await client.query(
        `INSERT INTO delivery_attempts
           (delivery_id, attempt_number, request_headers, response_status_code,
            response_time_ms, response_body_snippet, error_message)
         VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7)
         RETURNING id, delivery_id AS "deliveryId", attempt_number AS "attemptNumber",
                   response_status_code AS "responseStatusCode",
                   response_time_ms AS "responseTimeMs", created_at AS "createdAt"`,
        [
          deliveryId,
          attemptNumber,
          JSON.stringify(requestHeaders),
          responseStatusCode,
          responseTimeMs,
          responseBodySnippet,
          errorMessage,
        ]
      );

      const delRes = await client.query(
        `UPDATE deliveries
         SET status = $1,
             attempt_count = $2,
             last_status_code = $3,
             last_error = $4,
             last_attempt_at = NOW(),
             next_retry_at = $5,
             completed_at = $6,
             updated_at = NOW()
         WHERE id = $7
         RETURNING id, status, attempt_count AS "attemptCount",
                   last_status_code AS "lastStatusCode", last_error AS "lastError",
                   next_retry_at AS "nextRetryAt", completed_at AS "completedAt"`,
        [
          nextStatus,
          attemptNumber,
          responseStatusCode,
          errorMessage,
          nextRetryAt,
          completedAt,
          deliveryId,
        ]
      );

      return { attempt: attemptRes.rows[0], delivery: delRes.rows[0] };
    });
  },

  async markProcessing(deliveryId) {
    const { rows } = await query(
      `UPDATE deliveries SET status = 'PROCESSING', updated_at = NOW()
       WHERE id = $1 RETURNING id, status`,
      [deliveryId]
    );
    return rows[0] || null;
  },

  async resetForManualRetry(deliveryId) {
    const { rows } = await query(
      `UPDATE deliveries
       SET status = 'PENDING',
           next_retry_at = NULL,
           last_error = NULL,
           completed_at = NULL,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, status, attempt_count AS "attemptCount"`,
      [deliveryId]
    );
    return rows[0] || null;
  },

  async getProjectAnalytics(projectId, { from, to } = {}) {
    const start = from ? new Date(from) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const end = to ? new Date(to) : new Date();

    const [
      eventsCountRes,
      statusCountsRes,
      avgLatencyRes,
      topEventTypesRes,
      endpointsRes,
      recentFailuresRes,
      volumeSeriesRes,
      endpointStatsRes,
    ] = await Promise.all([
      query(
        `SELECT COUNT(*)::int AS total
         FROM events
         WHERE project_id = $1 AND created_at >= $2 AND created_at <= $3`,
        [projectId, start, end]
      ),
      query(
        `SELECT status, COUNT(*)::int AS count
         FROM deliveries
         WHERE project_id = $1 AND created_at >= $2 AND created_at <= $3
         GROUP BY status`,
        [projectId, start, end]
      ),
      query(
        `SELECT COALESCE(ROUND(AVG(da.response_time_ms)), 0)::int AS "avgMs"
         FROM delivery_attempts da
         INNER JOIN deliveries d ON d.id = da.delivery_id
         WHERE d.project_id = $1 AND da.created_at >= $2 AND da.created_at <= $3`,
        [projectId, start, end]
      ),
      query(
        `SELECT event_type AS "eventType", COUNT(*)::int AS count
         FROM events
         WHERE project_id = $1 AND created_at >= $2 AND created_at <= $3
         GROUP BY event_type
         ORDER BY count DESC
         LIMIT 10`,
        [projectId, start, end]
      ),
      query(
        `SELECT id, url, description, is_active AS "isActive"
         FROM webhook_endpoints
         WHERE project_id = $1`,
        [projectId]
      ),
      query(
        `SELECT d.id, d.event_id AS "eventId", d.status, d.last_status_code AS "lastStatusCode",
                d.last_error AS "lastError", d.updated_at AS "updatedAt",
                e.event_type AS "eType", we.id AS "epId", we.url AS "epUrl"
         FROM deliveries d
         INNER JOIN events e ON e.id = d.event_id
         INNER JOIN webhook_endpoints we ON we.id = d.endpoint_id
         WHERE d.project_id = $1
           AND d.status IN ('FAILED', 'PERMANENTLY_FAILED')
           AND d.created_at >= $2 AND d.created_at <= $3
         ORDER BY d.updated_at DESC
         LIMIT 10`,
        [projectId, start, end]
      ),
      query(
        `SELECT TO_CHAR(DATE_TRUNC('day', created_at), 'YYYY-MM-DD') AS date,
                COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE status = 'SUCCEEDED')::int AS succeeded,
                COUNT(*) FILTER (WHERE status IN ('FAILED', 'PERMANENTLY_FAILED'))::int AS failed,
                COUNT(*) FILTER (WHERE status IN ('PENDING', 'PROCESSING'))::int AS pending
         FROM deliveries
         WHERE project_id = $1 AND created_at >= $2 AND created_at <= $3
         GROUP BY DATE_TRUNC('day', created_at)
         ORDER BY DATE_TRUNC('day', created_at) ASC`,
        [projectId, start, end]
      ),
      query(
        `SELECT endpoint_id AS "endpointId", status, COUNT(*)::int AS count
         FROM deliveries
         WHERE project_id = $1 AND created_at >= $2 AND created_at <= $3
         GROUP BY endpoint_id, status`,
        [projectId, start, end]
      ),
    ]);

    const statusCounts = {
      PENDING: 0,
      PROCESSING: 0,
      SUCCEEDED: 0,
      FAILED: 0,
      PERMANENTLY_FAILED: 0,
    };

    for (const row of statusCountsRes.rows) {
      statusCounts[row.status] = row.count;
    }

    const totalEvents = eventsCountRes.rows[0]?.total || 0;
    const totalDeliveries = Object.values(statusCounts).reduce((a, b) => a + b, 0);
    const successfulDeliveries = statusCounts.SUCCEEDED;
    const failedDeliveries = statusCounts.FAILED + statusCounts.PERMANENTLY_FAILED;
    const pendingDeliveries = statusCounts.PENDING + statusCounts.PROCESSING;
    const terminalDeliveries = successfulDeliveries + failedDeliveries;
    const successRate =
      terminalDeliveries > 0
        ? Number(((successfulDeliveries / terminalDeliveries) * 100).toFixed(2))
        : 0;

    const endpointMap = new Map(
      endpointsRes.rows.map((ep) => [
        ep.id,
        {
          endpointId: ep.id,
          url: ep.url,
          description: ep.description,
          isActive: ep.isActive,
          total: 0,
          succeeded: 0,
          failed: 0,
          pending: 0,
        },
      ])
    );

    for (const row of endpointStatsRes.rows) {
      const target = endpointMap.get(row.endpointId);
      if (!target) continue;
      target.total += row.count;
      if (row.status === 'SUCCEEDED') target.succeeded += row.count;
      else if (row.status === 'FAILED' || row.status === 'PERMANENTLY_FAILED') {
        target.failed += row.count;
      } else {
        target.pending += row.count;
      }
    }

    return {
      range: { from: start.toISOString(), to: end.toISOString() },
      summary: {
        totalEvents,
        totalDeliveries,
        successfulDeliveries,
        failedDeliveries,
        permanentlyFailedDeliveries: statusCounts.PERMANENTLY_FAILED,
        pendingDeliveries,
        successRate,
        avgResponseTimeMs: avgLatencyRes.rows[0]?.avgMs || 0,
      },
      volumeOverTime: volumeSeriesRes.rows,
      topEventTypes: topEventTypesRes.rows,
      endpointPerformance: Array.from(endpointMap.values()).map((ep) => ({
        ...ep,
        successRate:
          ep.succeeded + ep.failed > 0
            ? Number(((ep.succeeded / (ep.succeeded + ep.failed)) * 100).toFixed(2))
            : 0,
      })),
      recentFailedDeliveries: recentFailuresRes.rows.map((r) => ({
        id: r.id,
        eventId: r.eventId,
        status: r.status,
        lastStatusCode: r.lastStatusCode,
        lastError: r.lastError,
        updatedAt: r.updatedAt,
        event: { id: r.eventId, eventType: r.eType },
        endpoint: { id: r.epId, url: r.epUrl },
      })),
    };
  },
};
