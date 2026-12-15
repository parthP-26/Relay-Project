/**
 * Development-only database seed script (pg + raw SQL).
 * DO NOT run against production databases.
 */
import bcrypt from 'bcrypt';
import { closeDb, withTransaction } from '../src/config/db.js';
import { encryptSecret, generateApiKey, generateSigningSecret } from '../src/utils/crypto.js';

async function seed() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run development seed script in production');
  }

  const demoEmail = 'dev@relay.local';
  const passwordHash = await bcrypt.hash('RelayDev123!', 12);

  let devPlaintextKey = null;

  await withTransaction(async (client) => {
    const userRes = await client.query(
      `INSERT INTO users (email, name, password_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [demoEmail, 'Relay Demo Developer', passwordHash]
    );
    const userId = userRes.rows[0].id;

    const projectRes = await client.query(
      `INSERT INTO projects (user_id, name, slug, description)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, slug) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [
        userId,
        'E-Commerce Orders (Dev)',
        'ecommerce-orders-dev',
        'Development-only sample project for testing order and payment webhooks.',
      ]
    );
    const projectId = projectRes.rows[0].id;

    const keyCountRes = await client.query(
      `SELECT COUNT(*)::int AS count FROM api_keys WHERE project_id = $1`,
      [projectId]
    );
    if (keyCountRes.rows[0].count === 0) {
      const generated = generateApiKey();
      devPlaintextKey = generated.plaintextKey;
      await client.query(
        `INSERT INTO api_keys (project_id, name, key_prefix, key_hash)
         VALUES ($1, $2, $3, $4)`,
        [projectId, 'Development Default Key', generated.keyPrefix, generated.keyHash]
      );
    }

    const epCountRes = await client.query(
      `SELECT COUNT(*)::int AS count FROM webhook_endpoints WHERE project_id = $1`,
      [projectId]
    );
    if (epCountRes.rows[0].count === 0) {
      const epRes = await client.query(
        `INSERT INTO webhook_endpoints (project_id, url, description, signing_secret_encrypted, is_active)
         VALUES ($1, $2, $3, $4, TRUE)
         RETURNING id`,
        [
          projectId,
          'https://example.com/webhooks/relay-dev',
          'Sample development webhook endpoint',
          encryptSecret(generateSigningSecret()),
        ]
      );
      const endpointId = epRes.rows[0].id;
      await client.query(
        `INSERT INTO event_subscriptions (endpoint_id, event_type)
         VALUES ($1, 'order.created'), ($1, 'payment.succeeded')`,
        [endpointId]
      );
    }
  });

  console.log('[Seed] Development data ensured for:', demoEmail);
  if (devPlaintextKey) {
    console.log('[Seed] Sample API Key (dev-only, shown once):', devPlaintextKey);
  }
}

seed()
  .catch((err) => {
    console.error('[Seed] Failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await closeDb();
  });
