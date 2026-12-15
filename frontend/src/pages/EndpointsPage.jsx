import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit, Play, Plus, Power, ShieldCheck, Trash2, X } from 'lucide-react';
import { endpointsApi } from '../services/api.js';
import {
  Badge,
  Button,
  Card,
  CopyButton,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingState,
  Textarea,
} from '../components/ui.jsx';

export function EndpointsPage() {
  const { projectId } = useParams();
  const queryClient = useQueryClient();

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [eventTypesRaw, setEventTypesRaw] = useState('order.created, payment.succeeded');
  const [isActive, setIsActive] = useState(true);
  const [newSubTypes, setNewSubTypes] = useState({});
  const [revealedSecret, setRevealedSecret] = useState('');
  const [feedback, setFeedback] = useState({ error: '', success: '' });

  const { data, isLoading, error } = useQuery({
    queryKey: ['endpoints', projectId],
    queryFn: () => endpointsApi.list(projectId),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['endpoints', projectId] });

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editingId) {
        return endpointsApi.update(editingId, {
          url: url.trim(),
          description: description.trim() || null,
          isActive,
        });
      }
      const eventTypes = eventTypesRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      return endpointsApi.create(projectId, {
        url: url.trim(),
        description: description.trim() || undefined,
        isActive,
        eventTypes,
      });
    },
    onSuccess: (res) => {
      setFeedback({ error: '', success: editingId ? 'Endpoint updated.' : 'Endpoint registered.' });
      if (!editingId && res?.data?.signingSecret) {
        setRevealedSecret(res.data.signingSecret);
      }
      resetForm();
      invalidate();
    },
    onError: (err) => setFeedback({ error: err.message, success: '' }),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, nextActive }) => endpointsApi.update(id, { isActive: nextActive }),
    onSuccess: () => {
      setFeedback({ error: '', success: 'Endpoint status updated.' });
      invalidate();
    },
    onError: (err) => setFeedback({ error: err.message, success: '' }),
  });

  const testMutation = useMutation({
    mutationFn: (id) => endpointsApi.test(id),
    onSuccess: (res) => {
      setFeedback({
        error: '',
        success: `Test event queued (delivery ${res.data.deliveryId}).`,
      });
      queryClient.invalidateQueries({ queryKey: ['deliveries', projectId] });
    },
    onError: (err) => setFeedback({ error: err.message, success: '' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => endpointsApi.remove(id),
    onSuccess: () => {
      setFeedback({ error: '', success: 'Endpoint deleted.' });
      invalidate();
    },
    onError: (err) => setFeedback({ error: err.message, success: '' }),
  });

  const addSubMutation = useMutation({
    mutationFn: ({ endpointId, eventType }) =>
      endpointsApi.addSubscription(endpointId, { eventType }),
    onSuccess: (_res, vars) => {
      setFeedback({ error: '', success: '' });
      setNewSubTypes((prev) => ({ ...prev, [vars.endpointId]: '' }));
      invalidate();
    },
    onError: (err) => setFeedback({ error: err.message, success: '' }),
  });

  const removeSubMutation = useMutation({
    mutationFn: (subscriptionId) => endpointsApi.removeSubscription(subscriptionId),
    onSuccess: invalidate,
    onError: (err) => setFeedback({ error: err.message, success: '' }),
  });

  function resetForm() {
    setShowForm(false);
    setEditingId(null);
    setUrl('');
    setDescription('');
    setEventTypesRaw('order.created, payment.succeeded');
    setIsActive(true);
  }

  function startEdit(ep) {
    setEditingId(ep.id);
    setUrl(ep.url);
    setDescription(ep.description || '');
    setIsActive(ep.isActive);
    setShowForm(true);
  }

  if (isLoading) return <LoadingState label="Loading endpoints..." />;
  if (error) return <ErrorAlert message={error.message} />;

  const endpoints = data?.data?.endpoints || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Endpoints & Subscriptions</h1>
          <p className="mt-1 text-sm text-slate-500">
            Register SSRF-protected webhook URLs and manage subscribed event types inline.
          </p>
        </div>
        <Button
          onClick={() => {
            if (showForm) resetForm();
            else setShowForm(true);
          }}
        >
          <Plus className="h-4 w-4" /> {showForm ? 'Close Form' : 'Register Endpoint'}
        </Button>
      </div>

      {revealedSecret && (
        <Card className="border-emerald-500/40 bg-emerald-500/5 p-5 space-y-2">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-500">
              <ShieldCheck className="h-4 w-4" />
              Save your endpoint HMAC signing secret now (shown once)
            </div>
            <div className="flex items-center gap-2">
              <CopyButton text={revealedSecret} label="Copy Secret" />
              <Button size="sm" variant="ghost" onClick={() => setRevealedSecret('')}>
                Dismiss
              </Button>
            </div>
          </div>
          <p className="break-all font-mono text-xs text-slate-700 dark:text-slate-200">
            {revealedSecret}
          </p>
        </Card>
      )}

      {feedback.error && <ErrorAlert message={feedback.error} />}
      {feedback.success && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-500">
          {feedback.success}
        </div>
      )}

      {showForm && (
        <Card className="p-5">
          <h2 className="text-sm font-semibold">
            {editingId ? 'Edit Webhook Endpoint' : 'Register Webhook Endpoint'}
          </h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="mt-4 space-y-4"
          >
            <Input
              label="Endpoint URL"
              type="url"
              required
              placeholder="https://api.yourdomain.com/webhooks"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <Textarea
              label="Description (optional)"
              rows={2}
              placeholder="Receives order and payment notifications"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            {!editingId && (
              <Input
                label="Initial Event Subscriptions (comma-separated)"
                placeholder="order.created, payment.succeeded"
                value={eventTypesRaw}
                onChange={(e) => setEventTypesRaw(e.target.value)}
              />
            )}
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              Endpoint active
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={resetForm}>
                Cancel
              </Button>
              <Button type="submit" loading={saveMutation.isPending}>
                {editingId ? 'Save Changes' : 'Create Endpoint'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {endpoints.length === 0 ? (
        <EmptyState
          title="No webhook endpoints registered"
          description="Add a webhook endpoint and subscribe it to event types like order.created."
          action={<Button onClick={() => setShowForm(true)}>Register Endpoint</Button>}
        />
      ) : (
        <div className="space-y-4">
          {endpoints.map((ep) => (
            <Card key={ep.id} className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="break-all font-mono text-sm font-semibold">{ep.url}</span>
                    <Badge variant={ep.isActive ? 'success' : 'neutral'}>
                      {ep.isActive ? 'Active' : 'Disabled'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500">
                    {ep.description || 'No description'} • {ep._count?.deliveries ?? 0} deliveries
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => testMutation.mutate(ep.id)}>
                    <Play className="h-3.5 w-3.5" /> Test
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => toggleMutation.mutate({ id: ep.id, nextActive: !ep.isActive })}
                  >
                    <Power className="h-3.5 w-3.5" /> {ep.isActive ? 'Disable' : 'Enable'}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => startEdit(ep)}>
                    <Edit className="h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      if (window.confirm(`Delete endpoint ${ep.url}?`)) {
                        deleteMutation.mutate(ep.id);
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-rose-500" />
                  </Button>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-500">Subscriptions:</span>
                  {ep.subscriptions?.length ? (
                    ep.subscriptions.map((sub) => (
                      <span
                        key={sub.id}
                        className="inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-xs font-medium text-indigo-400"
                      >
                        {sub.eventType}
                        <button
                          type="button"
                          onClick={() => removeSubMutation.mutate(sub.id)}
                          title="Unsubscribe"
                          className="rounded-full p-0.5 hover:bg-indigo-500/20"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-amber-500">No event subscriptions</span>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const eventType = (newSubTypes[ep.id] || '').trim();
                    if (!eventType) return;
                    addSubMutation.mutate({ endpointId: ep.id, eventType });
                  }}
                  className="flex items-center gap-2"
                >
                  <div className="max-w-xs flex-1">
                    <Input
                      placeholder="Add eventType (e.g. invoice.paid)"
                      value={newSubTypes[ep.id] || ''}
                      onChange={(e) =>
                        setNewSubTypes((prev) => ({ ...prev, [ep.id]: e.target.value }))
                      }
                    />
                  </div>
                  <Button type="submit" size="sm" variant="secondary">
                    <Plus className="h-3.5 w-3.5" /> Subscribe
                  </Button>
                </form>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
