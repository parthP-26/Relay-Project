export const RELAY_DOCS = [
  {
    sourceType: 'DOC',
    sourceId: 'hmac-verification',
    title: 'Webhook HMAC-SHA256 Signature Verification',
    content: [
      'Relay signs every outbound webhook HTTP POST request using HMAC-SHA256 over `${timestamp}.${rawBody}`.',
      'Headers included: X-Relay-Event-Id, X-Relay-Event-Type, X-Relay-Timestamp (Unix seconds), and X-Relay-Signature (`v1=<hex_digest>`).',
      'Receivers should verify signatures using crypto.timingSafeEqual against the endpoint signing secret and reject timestamps older than 5 minutes (300 seconds) to prevent replay attacks.',
    ].join('\n'),
  },
  {
    sourceType: 'DOC',
    sourceId: 'retry-policy',
    title: 'Automatic Retry Policy & Eligibility',
    content: [
      'Relay uses BullMQ delayed jobs to retry eligible failed webhook deliveries with stepped backoff intervals: 1 minute, 5 minutes, 15 minutes, 30 minutes, and 1 hour (up to 6 total attempts by default).',
      'Retryable failures: network/DNS/timeout errors, HTTP 5xx responses, HTTP 408 Request Timeout, and HTTP 429 Too Many Requests.',
      'Non-retryable permanent failures: HTTP 4xx client errors (400, 401, 403, 404, 422), blocked 3xx redirects, disabled endpoints, and SSRF policy blocks are marked PERMANENTLY_FAILED without automatic retries.',
      'Failed deliveries can be manually retried from the Deliveries dashboard or via POST /api/deliveries/:deliveryId/retry.',
    ].join('\n'),
  },
  {
    sourceType: 'DOC',
    sourceId: 'event-ingestion',
    title: 'Event Ingestion & Idempotency Guide',
    content: [
      'Applications ingest events via POST /api/v1/events authenticated with the X-API-Key header (`relay_live_...`).',
      'Request body requires `eventType` (e.g., `order.created`) and JSON `data`.',
      'Provide an optional `Idempotency-Key` header (or `idempotencyKey` body field) so network retries from your application do not create duplicate events or duplicate webhook deliveries.',
      'Webhook delivery is at-least-once; receivers should deduplicate using the X-Relay-Event-Id header.',
    ].join('\n'),
  },
  {
    sourceType: 'DOC',
    sourceId: 'ssrf-protection',
    title: 'Webhook Endpoint SSRF Protection',
    content: [
      'Relay validates registered webhook URLs to prevent Server-Side Request Forgery (SSRF).',
      'Localhost, private RFC1918 networks (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16), link-local/cloud metadata IPs (169.254.169.254), and IPv6 loopback/ULA ranges are blocked.',
      'DNS resolution is checked before dispatch and validated IPs are pinned on the outbound socket; HTTP redirects are blocked.',
    ].join('\n'),
  },
];
