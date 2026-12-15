import { env } from './env.js';

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Relay — Event & Webhook Delivery Platform API',
    version: '1.0.0',
    description:
      'REST API for ingesting events, managing multi-tenant webhook endpoints, inspecting delivery logs, and viewing analytics.',
  },
  servers: [
    { url: env.APP_URL, description: 'Relay API Server' },
  ],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Dashboard user JWT token',
      },
      ApiKeyAuth: {
        type: 'apiKey',
        in: 'header',
        name: 'X-API-Key',
        description: 'Project API key (e.g. relay_live_...)',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string', example: 'Request validation failed' },
              details: { type: 'array', items: { type: 'object' } },
            },
          },
        },
      },
      IngestEventRequest: {
        type: 'object',
        required: ['eventType', 'data'],
        properties: {
          eventType: { type: 'string', example: 'order.created' },
          data: {
            type: 'object',
            example: { orderId: 'ORD_501', amount: 5000, currency: 'INR' },
          },
          idempotencyKey: { type: 'string', example: 'idem_ord_501' },
        },
      },
      IngestEventResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          eventId: { type: 'string', example: 'cm3abc123' },
          status: { type: 'string', example: 'accepted' },
          deduplicated: { type: 'boolean', example: false },
          deliveriesScheduled: { type: 'integer', example: 2 },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        responses: {
          200: { description: 'Service healthy' },
          503: { description: 'Dependency unavailable' },
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new user',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email', 'password'],
                properties: {
                  name: { type: 'string', example: 'Ada Lovelace' },
                  email: { type: 'string', example: 'ada@example.com' },
                  password: { type: 'string', example: 'StrongPass123!' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'User registered and JWT issued' },
          400: { description: 'Validation error' },
          409: { description: 'Email already in use' },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Authenticate and receive a JWT',
        responses: {
          200: { description: 'Login successful' },
          401: { description: 'Invalid credentials' },
          429: { description: 'Too many login attempts' },
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        security: [{ BearerAuth: [] }],
        summary: 'Get current user profile',
        responses: { 200: { description: 'Authenticated user' } },
      },
      patch: {
        tags: ['Auth'],
        security: [{ BearerAuth: [] }],
        summary: 'Update user profile',
        responses: { 200: { description: 'Updated profile' } },
      },
    },
    '/api/auth/password': {
      patch: {
        tags: ['Auth'],
        security: [{ BearerAuth: [] }],
        summary: 'Change user password',
        responses: { 200: { description: 'Password updated' } },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'],
        security: [{ BearerAuth: [] }],
        summary: 'Logout current session',
        responses: { 200: { description: 'Logged out' } },
      },
    },
    '/api/projects': {
      get: {
        tags: ['Projects'],
        security: [{ BearerAuth: [] }],
        summary: 'List authenticated user projects',
        responses: { 200: { description: 'Project list' } },
      },
      post: {
        tags: ['Projects'],
        security: [{ BearerAuth: [] }],
        summary: 'Create a project',
        responses: { 201: { description: 'Project created' } },
      },
    },
    '/api/projects/{projectId}': {
      get: {
        tags: ['Projects'],
        security: [{ BearerAuth: [] }],
        summary: 'Get project details',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Project details' }, 404: { description: 'Not found' } },
      },
      patch: {
        tags: ['Projects'],
        security: [{ BearerAuth: [] }],
        summary: 'Update project',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Updated' } },
      },
      delete: {
        tags: ['Projects'],
        security: [{ BearerAuth: [] }],
        summary: 'Delete project',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Deleted' } },
      },
    },
    '/api/projects/{projectId}/keys': {
      get: {
        tags: ['API Keys'],
        security: [{ BearerAuth: [] }],
        summary: 'List project API keys',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'API key list (hashes/secrets omitted)' } },
      },
      post: {
        tags: ['API Keys'],
        security: [{ BearerAuth: [] }],
        summary: 'Create API key (plaintext returned once)',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 201: { description: 'API key generated' } },
      },
    },
    '/api/projects/{projectId}/keys/{keyId}/regenerate': {
      post: {
        tags: ['API Keys'],
        security: [{ BearerAuth: [] }],
        summary: 'Regenerate API key and revoke previous key',
        parameters: [
          { name: 'projectId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'keyId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { 201: { description: 'New API key returned once' } },
      },
    },
    '/api/projects/{projectId}/keys/{keyId}': {
      delete: {
        tags: ['API Keys'],
        security: [{ BearerAuth: [] }],
        summary: 'Revoke API key immediately',
        parameters: [
          { name: 'projectId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'keyId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: { description: 'Key revoked' } },
      },
    },
    '/api/v1/events': {
      post: {
        tags: ['Event Ingestion'],
        security: [{ ApiKeyAuth: [] }],
        summary: 'Ingest an event for asynchronous webhook delivery',
        parameters: [
          {
            name: 'Idempotency-Key',
            in: 'header',
            required: false,
            schema: { type: 'string' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/IngestEventRequest' },
            },
          },
        },
        responses: {
          202: {
            description: 'Event accepted',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/IngestEventResponse' },
              },
            },
          },
          200: { description: 'Idempotent replay returned existing event' },
          401: { description: 'Invalid or revoked API key' },
          429: { description: 'Ingestion rate limit exceeded' },
        },
      },
    },
    '/api/projects/{projectId}/events': {
      get: {
        tags: ['Events'],
        security: [{ BearerAuth: [] }],
        summary: 'List project events with filtering & pagination',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Paginated events' } },
      },
    },
    '/api/projects/{projectId}/events/{eventId}': {
      get: {
        tags: ['Events'],
        security: [{ BearerAuth: [] }],
        summary: 'Inspect event payload and linked deliveries',
        parameters: [
          { name: 'projectId', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'eventId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: { description: 'Event details' } },
      },
    },
    '/api/projects/{projectId}/endpoints': {
      get: {
        tags: ['Endpoints'],
        security: [{ BearerAuth: [] }],
        summary: 'List webhook endpoints for project',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Endpoints list' } },
      },
      post: {
        tags: ['Endpoints'],
        security: [{ BearerAuth: [] }],
        summary: 'Register webhook endpoint (SSRF validated)',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 201: { description: 'Endpoint registered' }, 400: { description: 'SSRF or URL error' } },
      },
    },
    '/api/endpoints/{endpointId}': {
      get: {
        tags: ['Endpoints'],
        security: [{ BearerAuth: [] }],
        summary: 'Get endpoint details and recent deliveries',
        parameters: [{ name: 'endpointId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Endpoint details' } },
      },
      patch: {
        tags: ['Endpoints'],
        security: [{ BearerAuth: [] }],
        summary: 'Update endpoint URL, description, or active state',
        parameters: [{ name: 'endpointId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Updated' } },
      },
      delete: {
        tags: ['Endpoints'],
        security: [{ BearerAuth: [] }],
        summary: 'Delete webhook endpoint',
        parameters: [{ name: 'endpointId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Deleted' } },
      },
    },
    '/api/endpoints/{endpointId}/test': {
      post: {
        tags: ['Endpoints'],
        security: [{ BearerAuth: [] }],
        summary: 'Send a synthetic relay.test event to endpoint',
        parameters: [{ name: 'endpointId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 202: { description: 'Test delivery queued' } },
      },
    },
    '/api/endpoints/{endpointId}/subscriptions': {
      get: {
        tags: ['Subscriptions'],
        security: [{ BearerAuth: [] }],
        summary: 'List endpoint event subscriptions',
        parameters: [{ name: 'endpointId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Subscriptions' } },
      },
      post: {
        tags: ['Subscriptions'],
        security: [{ BearerAuth: [] }],
        summary: 'Subscribe endpoint to an event type',
        parameters: [{ name: 'endpointId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 201: { description: 'Subscribed' } },
      },
    },
    '/api/subscriptions/{subscriptionId}': {
      delete: {
        tags: ['Subscriptions'],
        security: [{ BearerAuth: [] }],
        summary: 'Remove event subscription',
        parameters: [{ name: 'subscriptionId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Removed' } },
      },
    },
    '/api/projects/{projectId}/deliveries': {
      get: {
        tags: ['Deliveries'],
        security: [{ BearerAuth: [] }],
        summary: 'Search and filter delivery logs',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Paginated deliveries' } },
      },
    },
    '/api/deliveries/{deliveryId}': {
      get: {
        tags: ['Deliveries'],
        security: [{ BearerAuth: [] }],
        summary: 'Get delivery details and attempt history',
        parameters: [{ name: 'deliveryId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Delivery details' } },
      },
    },
    '/api/deliveries/{deliveryId}/retry': {
      post: {
        tags: ['Deliveries'],
        security: [{ BearerAuth: [] }],
        summary: 'Manually retry a failed or pending delivery',
        parameters: [{ name: 'deliveryId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 202: { description: 'Retry queued' } },
      },
    },
    '/api/projects/{projectId}/analytics': {
      get: {
        tags: ['Analytics'],
        security: [{ BearerAuth: [] }],
        summary: 'Get real-time project delivery analytics',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Analytics metrics and time-series' } },
      },
    },
    '/api/projects/{projectId}/ai/ask': {
      post: {
        tags: ['Relay AI'],
        security: [{ BearerAuth: [] }],
        summary: 'Ask Relay AI a question grounded in authorized project logs and docs',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['question'],
                properties: {
                  question: { type: 'string', example: 'Why did my recent delivery fail?' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Grounded AI answer with source citations' },
          401: { description: 'Unauthorized' },
          404: { description: 'Project not found or not owned by user' },
        },
      },
    },
    '/api/projects/{projectId}/ai/sync': {
      post: {
        tags: ['Relay AI'],
        security: [{ BearerAuth: [] }],
        summary: 'Incrementally index project events and delivery logs into pgvector',
        parameters: [{ name: 'projectId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Sync statistics' } },
      },
    },
  },
};
