import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { httpLogger } from './config/logger.js';
import { query as dbQuery } from './config/db.js';
import { getRedisClient } from './config/redis.js';
import { openApiSpec } from './config/swagger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { generalApiRateLimiter } from './middleware/rateLimiter.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createProjectRouter } from './routes/projectRoutes.js';
import { createIngestRouter } from './routes/ingestRoutes.js';
import { createEndpointRouter } from './routes/endpointRoutes.js';
import { createSubscriptionRouter } from './routes/subscriptionRoutes.js';
import { createDeliveryRouter } from './routes/deliveryRoutes.js';

export function createApp({
  authRouter = createAuthRouter(),
  projectRouter = createProjectRouter(),
  ingestRouter = createIngestRouter(),
  endpointRouter = createEndpointRouter(),
  subscriptionRouter = createSubscriptionRouter(),
  deliveryRouter = createDeliveryRouter(),
  healthCheckFn = defaultHealthCheck,
} = {}) {
  const app = express();

  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '256kb' }));
  app.use(httpLogger);
  app.use('/api', generalApiRateLimiter);

  app.get('/', (_req, res) => {
    res.status(200).json({
      success: true,
      service: 'relay-api',
      health: '/api/health',
      docs: '/api/docs',
    });
  });

  app.get('/api/health', async (_req, res) => {
    const status = await healthCheckFn();
    const code = status.ok ? 200 : 503;
    res.status(code).json({
      success: status.ok,
      service: 'relay-api',
      timestamp: new Date().toISOString(),
      dependencies: status.dependencies,
    });
  });

  app.get('/api/docs.json', (_req, res) => {
    res.status(200).json(openApiSpec);
  });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use('/api/auth', authRouter);
  app.use('/api/projects', projectRouter);
  app.use('/api/v1', ingestRouter);
  app.use('/api/endpoints', endpointRouter);
  app.use('/api/subscriptions', subscriptionRouter);
  app.use('/api/deliveries', deliveryRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

async function defaultHealthCheck() {
  const dependencies = {
    postgres: 'unknown',
    redis: 'unknown',
  };

  try {
    await dbQuery('SELECT 1');
    dependencies.postgres = 'up';
  } catch {
    dependencies.postgres = 'down';
  }

  try {
    const redis = getRedisClient();
    const pong = await redis.ping();
    dependencies.redis = pong === 'PONG' ? 'up' : 'degraded';
  } catch {
    dependencies.redis = 'down';
  }

  const ok = dependencies.postgres === 'up' && dependencies.redis === 'up';
  return { ok, dependencies };
}
