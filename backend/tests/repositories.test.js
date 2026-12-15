import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockQuery = vi.fn();
const mockClientQuery = vi.fn();
const mockRelease = vi.fn();

vi.mock('../src/config/db.js', () => ({
  query: (...args) => mockQuery(...args),
  withTransaction: async (fn) => {
    const client = { query: mockClientQuery };
    await mockClientQuery('BEGIN');
    try {
      const result = await fn(client);
      await mockClientQuery('COMMIT');
      return result;
    } catch (err) {
      await mockClientQuery('ROLLBACK');
      throw err;
    } finally {
      mockRelease();
    }
  },
  closeDb: vi.fn(),
}));

import { userRepository } from '../src/repositories/userRepository.js';
import { eventRepository } from '../src/repositories/eventRepository.js';
import { deliveryRepository } from '../src/repositories/deliveryRepository.js';

describe('PostgreSQL Repositories (pg + parameterized SQL)', () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockClientQuery.mockReset();
    mockRelease.mockReset();
  });

  it('uses parameterized SQL when creating a user', async () => {
    const fakeUser = {
      id: 'usr_1',
      email: 'ada@example.com',
      name: 'Ada',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    mockQuery.mockResolvedValueOnce({ rows: [fakeUser] });

    const res = await userRepository.create({
      email: 'ada@example.com',
      name: 'Ada',
      passwordHash: 'hashed_pw',
    });

    expect(res).toEqual(fakeUser);
    const [sql, params] = mockQuery.mock.calls[0];
    expect(sql).toContain('INSERT INTO users');
    expect(sql).toContain('$1');
    expect(params).toEqual(['ada@example.com', 'Ada', 'hashed_pw']);
  });

  it('creates event, idempotency record, and matching deliveries inside one SQL transaction', async () => {
    // 1. findByIdempotencyKey check
    mockQuery.mockResolvedValueOnce({ rows: [] });
    // 2. BEGIN
    mockClientQuery.mockResolvedValueOnce({ rows: [] });
    // 3. INSERT INTO events
    mockClientQuery.mockResolvedValueOnce({
      rows: [
        {
          id: 'evt_1',
          projectId: 'prj_1',
          eventType: 'order.created',
          payload: { total: 500 },
          idempotencyKey: 'idem_1',
          createdAt: new Date(),
        },
      ],
    });
    // 4. INSERT INTO idempotency_records
    mockClientQuery.mockResolvedValueOnce({ rows: [] });
    // 5. SELECT matching webhook_endpoints
    mockClientQuery.mockResolvedValueOnce({ rows: [{ id: 'ep_1' }] });
    // 6. INSERT INTO deliveries
    mockClientQuery.mockResolvedValueOnce({
      rows: [{ id: 'del_1', eventId: 'evt_1', endpointId: 'ep_1', status: 'PENDING' }],
    });
    // 7. COMMIT
    mockClientQuery.mockResolvedValueOnce({ rows: [] });

    const res = await eventRepository.createWithDeliveries({
      projectId: 'prj_1',
      eventType: 'order.created',
      payload: { total: 500 },
      idempotencyKey: 'idem_1',
      maxAttempts: 6,
    });

    expect(res.deduplicated).toBe(false);
    expect(res.event.id).toBe('evt_1');
    expect(res.deliveries).toHaveLength(1);
    expect(mockClientQuery.mock.calls[0][0]).toBe('BEGIN');
    expect(mockClientQuery.mock.calls[mockClientQuery.mock.calls.length - 1][0]).toBe('COMMIT');
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it('records delivery attempt and updates delivery status in one SQL transaction', async () => {
    mockClientQuery
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [{ id: 'att_1', attemptNumber: 1 }] }) // INSERT attempt
      .mockResolvedValueOnce({ rows: [{ id: 'del_1', status: 'SUCCEEDED' }] }) // UPDATE delivery
      .mockResolvedValueOnce({ rows: [] }); // COMMIT

    const res = await deliveryRepository.recordAttemptAndUpdate({
      deliveryId: 'del_1',
      attemptNumber: 1,
      requestHeaders: { 'Content-Type': 'application/json' },
      responseStatusCode: 200,
      responseTimeMs: 35,
      responseBodySnippet: '{"ok":true}',
      errorMessage: null,
      nextStatus: 'SUCCEEDED',
      nextRetryAt: null,
      completedAt: new Date(),
    });

    expect(res.attempt.id).toBe('att_1');
    expect(res.delivery.status).toBe('SUCCEEDED');
    expect(mockClientQuery.mock.calls[0][0]).toBe('BEGIN');
    expect(mockClientQuery.mock.calls[3][0]).toBe('COMMIT');
  });
});
