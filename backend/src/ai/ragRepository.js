import { query, withTransaction } from '../config/db.js';

export function toVectorLiteral(embedding) {
  if (!Array.isArray(embedding) || embedding.length === 0) {
    throw new Error('Embedding vector must be a non-empty array');
  }
  const safeNums = embedding.map((n) => {
    const val = Number(n);
    if (!Number.isFinite(val)) {
      throw new Error('Embedding vector contains non-finite value');
    }
    return val;
  });
  return `[${safeNums.join(',')}]`;
}

export const ragRepository = {
  async getDocumentHash(projectId, sourceType, sourceId) {
    if (projectId === null) {
      const { rows } = await query(
        `SELECT content_hash AS "contentHash"
         FROM ai_documents
         WHERE project_id IS NULL AND source_type = $1 AND source_id = $2`,
        [sourceType, sourceId]
      );
      return rows[0]?.contentHash || null;
    }

    const { rows } = await query(
      `SELECT content_hash AS "contentHash"
       FROM ai_documents
       WHERE project_id = $1 AND source_type = $2 AND source_id = $3`,
      [projectId, sourceType, sourceId]
    );
    return rows[0]?.contentHash || null;
  },

  async upsertDocumentWithEmbeddings({
    projectId,
    sourceType,
    sourceId,
    title,
    content,
    contentHash,
    metadata = {},
    chunks,
  }) {
    return withTransaction(async (client) => {
      let existingId = null;

      if (projectId === null) {
        const res = await client.query(
          `SELECT id FROM ai_documents
           WHERE project_id IS NULL AND source_type = $1 AND source_id = $2`,
          [sourceType, sourceId]
        );
        existingId = res.rows[0]?.id || null;
      } else {
        const res = await client.query(
          `SELECT id FROM ai_documents
           WHERE project_id = $1 AND source_type = $2 AND source_id = $3`,
          [projectId, sourceType, sourceId]
        );
        existingId = res.rows[0]?.id || null;
      }

      let documentId = existingId;

      if (documentId) {
        await client.query(
          `UPDATE ai_documents
           SET title = $1, content = $2, content_hash = $3, metadata = $4::jsonb, updated_at = NOW()
           WHERE id = $5`,
          [title, content, contentHash, JSON.stringify(metadata), documentId]
        );
        await client.query(`DELETE FROM ai_embeddings WHERE document_id = $1`, [documentId]);
      } else {
        const insertRes = await client.query(
          `INSERT INTO ai_documents (project_id, source_type, source_id, title, content, content_hash, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
           RETURNING id`,
          [projectId, sourceType, sourceId, title, content, contentHash, JSON.stringify(metadata)]
        );
        documentId = insertRes.rows[0].id;
      }

      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const vecLiteral = toVectorLiteral(chunk.embedding);
        await client.query(
          `INSERT INTO ai_embeddings (document_id, project_id, chunk_index, chunk_text, embedding, metadata)
           VALUES ($1, $2, $3, $4, $5::vector, $6::jsonb)`,
          [
            documentId,
            projectId,
            i,
            chunk.text,
            vecLiteral,
            JSON.stringify({ sourceType, sourceId, title, ...metadata }),
          ]
        );
      }

      return { documentId, chunksInserted: chunks.length };
    });
  },

  /**
   * Vector similarity search strictly scoped to the authorized projectId
   * (plus global Relay DOCs when includeGlobalDocs is true).
   */
  async searchSimilarChunks({
    projectId,
    queryEmbedding,
    limit = 8,
    includeGlobalDocs = true,
  }) {
    const vecLiteral = toVectorLiteral(queryEmbedding);
    const { rows } = await query(
      `SELECT ae.id,
              ae.document_id AS "documentId",
              ae.project_id AS "projectId",
              ae.chunk_index AS "chunkIndex",
              ae.chunk_text AS "chunkText",
              ad.source_type AS "sourceType",
              ad.source_id AS "sourceId",
              ad.title,
              ae.metadata,
              1 - (ae.embedding <=> $3::vector) AS similarity
       FROM ai_embeddings ae
       INNER JOIN ai_documents ad ON ad.id = ae.document_id
       WHERE (
         ae.project_id = $1
         OR ($2::boolean = TRUE AND ae.project_id IS NULL AND ad.source_type = 'DOC')
       )
       ORDER BY ae.embedding <=> $3::vector ASC
       LIMIT $4`,
      [projectId, includeGlobalDocs, vecLiteral, limit]
    );
    return rows;
  },

  /**
   * Fetches authorized project events, deliveries, and attempts for RAG indexing.
   * Never selects signing_secret_encrypted, api_keys.key_hash, or user credentials.
   */
  async fetchProjectLogSnapshot(projectId) {
    const [eventsRes, deliveriesRes, endpointStatsRes] = await Promise.all([
      query(
        `SELECT id, event_type AS "eventType", payload, idempotency_key AS "idempotencyKey",
                created_at AS "createdAt"
         FROM events
         WHERE project_id = $1
         ORDER BY created_at DESC
         LIMIT 30`,
        [projectId]
      ),
      query(
        `SELECT d.id, d.event_id AS "eventId", d.status, d.attempt_count AS "attemptCount",
                d.max_attempts AS "maxAttempts", d.last_status_code AS "lastStatusCode",
                d.last_error AS "lastError", d.next_retry_at AS "nextRetryAt",
                d.created_at AS "createdAt", d.updated_at AS "updatedAt",
                e.event_type AS "eventType",
                we.url AS "endpointUrl",
                COALESCE(
                  (SELECT json_agg(json_build_object(
                    'attemptNumber', da.attempt_number,
                    'statusCode', da.response_status_code,
                    'responseTimeMs', da.response_time_ms,
                    'errorMessage', da.error_message,
                    'responseSnippet', da.response_body_snippet,
                    'createdAt', da.created_at
                  ) ORDER BY da.attempt_number ASC)
                   FROM delivery_attempts da WHERE da.delivery_id = d.id),
                  '[]'::json
                ) AS attempts
         FROM deliveries d
         INNER JOIN events e ON e.id = d.event_id
         INNER JOIN webhook_endpoints we ON we.id = d.endpoint_id
         WHERE d.project_id = $1
         ORDER BY d.updated_at DESC
         LIMIT 40`,
        [projectId]
      ),
      query(
        `SELECT we.id, we.url, we.is_active AS "isActive",
                COUNT(d.id)::int AS total,
                COUNT(d.id) FILTER (WHERE d.status = 'SUCCEEDED')::int AS succeeded,
                COUNT(d.id) FILTER (WHERE d.status IN ('FAILED', 'PERMANENTLY_FAILED'))::int AS failed
         FROM webhook_endpoints we
         LEFT JOIN deliveries d ON d.endpoint_id = we.id
         WHERE we.project_id = $1
         GROUP BY we.id, we.url, we.is_active`,
        [projectId]
      ),
    ]);

    return {
      events: eventsRes.rows,
      deliveries: deliveriesRes.rows,
      endpointStats: endpointStatsRes.rows,
    };
  },
};
