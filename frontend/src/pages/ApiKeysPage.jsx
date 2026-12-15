import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { KeyRound, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { keysApi } from '../services/api.js';
import {
  Badge,
  Button,
  Card,
  CopyButton,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingState,
} from '../components/ui.jsx';
import { formatDateTime } from '../utils/format.js';

export function ApiKeysPage() {
  const { projectId } = useParams();
  const queryClient = useQueryClient();
  const [revealedKey, setRevealedKey] = useState(null);
  const [actionError, setActionError] = useState('');

  const { register, handleSubmit, reset } = useForm({
    defaultValues: { name: '' },
  });

  const keysQuery = useQuery({
    queryKey: ['keys', projectId],
    queryFn: () => keysApi.list(projectId),
  });

  const createMutation = useMutation({
    mutationFn: (body) => keysApi.create(projectId, body),
    onSuccess: (res) => {
      setActionError('');
      setRevealedKey(res.data.plaintextKey);
      reset();
      queryClient.invalidateQueries({ queryKey: ['keys', projectId] });
    },
    onError: (err) => setActionError(err.message),
  });

  const regenerateMutation = useMutation({
    mutationFn: (keyId) => keysApi.regenerate(projectId, keyId),
    onSuccess: (res) => {
      setActionError('');
      setRevealedKey(res.data.plaintextKey);
      queryClient.invalidateQueries({ queryKey: ['keys', projectId] });
    },
    onError: (err) => setActionError(err.message),
  });

  const revokeMutation = useMutation({
    mutationFn: (keyId) => keysApi.revoke(projectId, keyId),
    onSuccess: () => {
      setActionError('');
      queryClient.invalidateQueries({ queryKey: ['keys', projectId] });
    },
    onError: (err) => setActionError(err.message),
  });

  if (keysQuery.isLoading) return <LoadingState label="Loading API keys..." />;
  if (keysQuery.error) return <ErrorAlert message={keysQuery.error.message} />;

  const keys = keysQuery.data?.data?.keys || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">API Keys</h1>
        <p className="mt-1 text-sm text-slate-500">
          Authenticate backend applications calling <code className="font-mono">POST /api/v1/events</code>.
          Keys are hashed with SHA-256 and displayed only once upon creation.
        </p>
      </div>

      {revealedKey && (
        <Card className="border-emerald-500/40 bg-emerald-500/5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-500">
                <ShieldAlert className="h-4 w-4" />
                Copy your new API key now — it will never be shown again
              </div>
              <p className="font-mono text-xs text-slate-800 dark:text-slate-200 break-all">
                {revealedKey}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <CopyButton text={revealedKey} label="Copy Key" />
              <Button variant="ghost" size="sm" onClick={() => setRevealedKey(null)}>
                Dismiss
              </Button>
            </div>
          </div>
        </Card>
      )}

      <Card className="p-5">
        <form
          onSubmit={handleSubmit((vals) => createMutation.mutate(vals))}
          className="flex flex-wrap items-end gap-3"
        >
          <div className="min-w-[240px] flex-1">
            <Input
              label="New API Key Label"
              placeholder="e.g. Orders Microservice (Prod)"
              required
              {...register('name', { required: true, minLength: 2 })}
            />
          </div>
          <Button type="submit" loading={createMutation.isPending}>
            <KeyRound className="h-4 w-4" /> Generate Key
          </Button>
        </form>
        {actionError && (
          <div className="mt-3">
            <ErrorAlert message={actionError} />
          </div>
        )}
      </Card>

      {keys.length === 0 ? (
        <EmptyState
          title="No API keys generated"
          description="Generate your first project API key above to start ingesting events."
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900/50">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Prefix</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3">Last Used</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {keys.map((k) => {
                const revoked = Boolean(k.revokedAt);
                return (
                  <tr key={k.id}>
                    <td className="px-4 py-3 font-medium">{k.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {k.keyPrefix}...
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={revoked ? 'danger' : 'success'}>
                        {revoked ? 'Revoked' : 'Active'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDateTime(k.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDateTime(k.lastUsedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!revoked && (
                        <div className="inline-flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => regenerateMutation.mutate(k.id)}
                          >
                            <RefreshCw className="h-3.5 w-3.5" /> Regenerate
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              if (window.confirm(`Revoke API key "${k.name}" immediately?`)) {
                                revokeMutation.mutate(k.id);
                              }
                            }}
                          >
                            <Trash2 className="h-4 w-4 text-rose-500" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
