import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Search, Send, X, Zap } from 'lucide-react';
import { deliveriesApi, endpointsApi, eventsApi } from '../services/api.js';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingState,
  Textarea,
} from '../components/ui.jsx';
import { formatDateTime, getStatusVariant } from '../utils/format.js';

export function DeliveriesPage() {
  const { projectId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState('deliveries');
  const [eventIdFilter, setEventIdFilter] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [endpointFilter, setEndpointFilter] = useState('');
  const [page, setPage] = useState(1);

  const selectedDeliveryId = searchParams.get('deliveryId') || '';

  // Send Event Tester state
  const [showSendForm, setShowSendForm] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [sendEventType, setSendEventType] = useState('order.created');
  const [sendPayload, setSendPayload] = useState('{\n  "orderId": "ORD_501",\n  "amount": 5000\n}');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [sendStatus, setSendStatus] = useState({ error: '', result: null, loading: false });
  const [retryError, setRetryError] = useState('');

  const endpointsQuery = useQuery({
    queryKey: ['endpoints', projectId],
    queryFn: () => endpointsApi.list(projectId),
  });

  const deliveriesQuery = useQuery({
    queryKey: [
      'deliveries',
      projectId,
      { eventIdFilter, eventTypeFilter, statusFilter, endpointFilter, page },
    ],
    queryFn: () =>
      deliveriesApi.list(projectId, {
        ...(eventIdFilter ? { eventId: eventIdFilter } : {}),
        ...(eventTypeFilter ? { eventType: eventTypeFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(endpointFilter ? { endpointId: endpointFilter } : {}),
        page,
        limit: 20,
      }),
    enabled: tab === 'deliveries',
  });

  const eventsQuery = useQuery({
    queryKey: ['events', projectId, { eventTypeFilter, eventIdFilter, page }],
    queryFn: () =>
      eventsApi.list(projectId, {
        ...(eventIdFilter ? { search: eventIdFilter } : {}),
        ...(eventTypeFilter ? { eventType: eventTypeFilter } : {}),
        page,
        limit: 20,
      }),
    enabled: tab === 'events',
  });

  const detailQuery = useQuery({
    queryKey: ['delivery', selectedDeliveryId],
    queryFn: () => deliveriesApi.get(selectedDeliveryId),
    enabled: Boolean(selectedDeliveryId),
  });

  const retryMutation = useMutation({
    mutationFn: (deliveryId) => deliveriesApi.retry(deliveryId),
    onSuccess: () => {
      setRetryError('');
      queryClient.invalidateQueries({ queryKey: ['deliveries', projectId] });
      if (selectedDeliveryId) {
        queryClient.invalidateQueries({ queryKey: ['delivery', selectedDeliveryId] });
      }
    },
    onError: (err) => setRetryError(err.message),
  });

  const handleSendTestEvent = async (e) => {
    e.preventDefault();
    setSendStatus({ error: '', result: null, loading: true });
    try {
      const parsedData = JSON.parse(sendPayload);
      const res = await eventsApi.ingestWithApiKey(
        apiKeyInput.trim(),
        { eventType: sendEventType.trim(), data: parsedData },
        idempotencyKey.trim() || undefined
      );
      setSendStatus({ error: '', result: res, loading: false });
      queryClient.invalidateQueries({ queryKey: ['deliveries', projectId] });
      queryClient.invalidateQueries({ queryKey: ['events', projectId] });
      queryClient.invalidateQueries({ queryKey: ['analytics', projectId] });
    } catch (err) {
      setSendStatus({
        error: err?.response?.data?.error?.message || err.message || 'Failed to ingest event',
        result: null,
        loading: false,
      });
    }
  };

  const openInspector = (id) => {
    const next = new URLSearchParams(searchParams);
    next.set('deliveryId', id);
    setSearchParams(next);
  };

  const closeInspector = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('deliveryId');
    setSearchParams(next);
  };

  const endpoints = endpointsQuery.data?.data?.endpoints || [];
  const activeQuery = tab === 'deliveries' ? deliveriesQuery : eventsQuery;

  if (activeQuery.isLoading) return <LoadingState label={`Loading ${tab}...`} />;
  if (activeQuery.error) return <ErrorAlert message={activeQuery.error.message} />;

  const items = activeQuery.data?.data?.items || [];
  const pagination = activeQuery.data?.data?.pagination || { page: 1, totalPages: 1 };
  const detail = detailQuery.data?.data?.delivery;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Deliveries & Events</h1>
          <p className="mt-1 text-sm text-slate-500">
            Inspect ingested events, delivery status, attempt latency, and trigger manual retries.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setTab('deliveries');
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'deliveries'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Delivery Logs
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('events');
                setPage(1);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                tab === 'events'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Events
            </button>
          </div>

          <Button onClick={() => setShowSendForm((v) => !v)}>
            <Send className="h-4 w-4" /> {showSendForm ? 'Close Tester' : 'Send Event'}
          </Button>
        </div>
      </div>

      {showSendForm && (
        <Card className="p-5">
          <h2 className="text-sm font-semibold">Ingest Event (POST /api/v1/events)</h2>
          <form onSubmit={handleSendTestEvent} className="mt-4 space-y-4">
            {sendStatus.error && <ErrorAlert message={sendStatus.error} />}
            {sendStatus.result && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-500">
                Accepted <code className="font-mono">{sendStatus.result.eventId}</code> •
                Deliveries scheduled: {sendStatus.result.deliveriesScheduled}
                {sendStatus.result.deduplicated ? ' (Idempotent Replay)' : ''}
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-3">
              <Input
                label="Project API Key (X-API-Key)"
                placeholder="relay_live_..."
                required
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
              />
              <Input
                label="Event Type"
                required
                value={sendEventType}
                onChange={(e) => setSendEventType(e.target.value)}
              />
              <Input
                label="Idempotency-Key (optional)"
                placeholder="ord_501_v1"
                value={idempotencyKey}
                onChange={(e) => setIdempotencyKey(e.target.value)}
              />
            </div>
            <Textarea
              label="JSON Payload (data)"
              rows={4}
              className="font-mono text-xs"
              value={sendPayload}
              onChange={(e) => setSendPayload(e.target.value)}
            />
            <div className="flex justify-end">
              <Button type="submit" loading={sendStatus.loading}>
                <Zap className="h-4 w-4" /> Dispatch Event
              </Button>
            </div>
          </form>
        </Card>
      )}

      {retryError && <ErrorAlert message={retryError} />}

      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search Event ID..."
              value={eventIdFilter}
              onChange={(e) => {
                setEventIdFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <Input
            placeholder="Event Type (e.g. order.created)"
            value={eventTypeFilter}
            onChange={(e) => {
              setEventTypeFilter(e.target.value);
              setPage(1);
            }}
          />
          {tab === 'deliveries' && (
            <>
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">All statuses</option>
                <option value="PENDING">PENDING</option>
                <option value="PROCESSING">PROCESSING</option>
                <option value="SUCCEEDED">SUCCEEDED</option>
                <option value="FAILED">FAILED</option>
                <option value="PERMANENTLY_FAILED">PERMANENTLY_FAILED</option>
              </select>
              <select
                aria-label="Filter by endpoint"
                value={endpointFilter}
                onChange={(e) => {
                  setEndpointFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">All endpoints</option>
                {endpoints.map((ep) => (
                  <option key={ep.id} value={ep.id}>
                    {ep.url}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </Card>

      {selectedDeliveryId && detail && (
        <Card className="border-indigo-500/40 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="font-mono text-sm font-semibold">{detail.id}</h2>
              <Badge variant={getStatusVariant(detail.status)}>{detail.status}</Badge>
            </div>
            <div className="flex items-center gap-2">
              {detail.status !== 'SUCCEEDED' && detail.status !== 'PROCESSING' && (
                <Button
                  size="sm"
                  onClick={() => retryMutation.mutate(detail.id)}
                  loading={retryMutation.isPending}
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Manual Retry
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={closeInspector}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-500">
                Redacted Event Payload ({detail.event?.eventType})
              </p>
              <pre className="max-h-56 overflow-auto rounded-lg bg-slate-950 p-3 font-mono text-xs text-slate-200">
                {JSON.stringify(detail.event?.payload, null, 2)}
              </pre>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-semibold text-slate-500">
                Attempt History ({detail.attempts?.length || 0})
              </p>
              <div className="max-h-56 space-y-2 overflow-auto">
                {!detail.attempts?.length ? (
                  <p className="text-xs text-slate-500">No attempts executed yet.</p>
                ) : (
                  detail.attempts.map((att) => (
                    <div
                      key={att.id}
                      className="rounded-lg border border-slate-200 p-2.5 text-xs dark:border-slate-800"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">
                          Attempt #{att.attemptNumber} •{' '}
                          {att.responseStatusCode ? `HTTP ${att.responseStatusCode}` : 'Network Error'}
                        </span>
                        <span className="text-slate-500">{att.responseTimeMs} ms</span>
                      </div>
                      {att.errorMessage && <p className="mt-1 text-rose-500">{att.errorMessage}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </Card>
      )}

      {items.length === 0 ? (
        <EmptyState
          title={`No ${tab} found`}
          description="Send an event with your project API key or clear active filters."
        />
      ) : tab === 'deliveries' ? (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900/50">
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Endpoint</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">HTTP</th>
                <th className="px-4 py-3">Attempts</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {items.map((d) => (
                <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                  <td className="px-4 py-3">
                    <span className="font-mono text-xs font-medium text-indigo-500">
                      {d.event?.eventType || d.eventId}
                    </span>
                    <p className="font-mono text-[11px] text-slate-400">{d.eventId}</p>
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">
                    {d.endpoint?.url}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={getStatusVariant(d.status)}>{d.status}</Badge>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{d.lastStatusCode ?? '—'}</td>
                  <td className="px-4 py-3 text-xs">
                    {d.attemptCount}/{d.maxAttempts}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatDateTime(d.lastAttemptAt || d.createdAt)}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-2">
                      <Button size="sm" variant="secondary" onClick={() => openInspector(d.id)}>
                        Inspect
                      </Button>
                      {(d.status === 'FAILED' || d.status === 'PERMANENTLY_FAILED') && (
                        <Button
                          size="sm"
                          onClick={() => retryMutation.mutate(d.id)}
                          loading={retryMutation.isPending}
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Retry
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900/50">
              <tr>
                <th className="px-4 py-3">Event ID</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Deliveries</th>
                <th className="px-4 py-3">Idempotency Key</th>
                <th className="px-4 py-3">Ingested</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {items.map((ev) => (
                <tr key={ev.id}>
                  <td className="px-4 py-3 font-mono text-xs">{ev.id}</td>
                  <td className="px-4 py-3">
                    <Badge variant="info">{ev.eventType}</Badge>
                  </td>
                  <td className="px-4 py-3 text-xs">{ev._count?.deliveries ?? 0}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">
                    {ev.idempotencyKey || '—'}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    {formatDateTime(ev.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-end gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </Button>
          <span className="text-xs text-slate-500">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
