import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, FolderKanban, KeyRound, Plus, Send, Trash2, Webhook, Zap } from 'lucide-react';
import { projectsApi } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  Button,
  Card,
  EmptyState,
  ErrorAlert,
  Input,
  LoadingState,
  StatCard,
  Textarea,
} from '../components/ui.jsx';
import { formatShortDate } from '../utils/format.js';

const createSchema = z.object({
  name: z.string().min(2, 'Project name must be at least 2 characters').max(80),
  description: z.string().max(500).optional(),
});

export function ProjectsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [formError, setFormError] = useState('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createSchema),
  });

  const deleteMutation = useMutation({
    mutationFn: (projectId) => projectsApi.remove(projectId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['projects'] }),
  });

  const onCreateSubmit = async (values) => {
    setFormError('');
    try {
      const res = await projectsApi.create(values);
      reset();
      setShowCreate(false);
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      navigate(`/projects/${res.data.project.id}`);
    } catch (err) {
      setFormError(err.message);
    }
  };

  if (isLoading) return <LoadingState label="Loading projects..." />;
  if (error) return <ErrorAlert message={error.message} />;

  const projects = data?.data?.projects || [];
  const totals = projects.reduce(
    (acc, p) => {
      acc.events += p._count?.events || 0;
      acc.endpoints += p._count?.endpoints || 0;
      acc.deliveries += p._count?.deliveries || 0;
      return acc;
    },
    { events: 0, endpoints: 0, deliveries: 0 }
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {user?.name ? `${user.name}'s Projects` : 'Projects'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Reliable event delivery, without the complexity. Manage your projects below.
          </p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)}>
          <Plus className="h-4 w-4" /> {showCreate ? 'Close Form' : 'New Project'}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Projects" value={projects.length} icon={FolderKanban} />
        <StatCard label="Events Ingested" value={totals.events} icon={Zap} />
        <StatCard label="Endpoints" value={totals.endpoints} icon={Webhook} />
        <StatCard label="Deliveries" value={totals.deliveries} icon={Send} />
      </div>

      {showCreate && (
        <Card className="p-6">
          <h2 className="text-base font-semibold">Create Project</h2>
          <form onSubmit={handleSubmit(onCreateSubmit)} className="mt-4 space-y-4">
            <ErrorAlert message={formError} />
            <Input
              label="Project Name"
              placeholder="e.g. Payments Production"
              error={errors.name?.message}
              {...register('name')}
            />
            <Textarea
              label="Description (optional)"
              rows={2}
              placeholder="Handles checkout, order, and invoice webhooks"
              error={errors.description?.message}
              {...register('description')}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={isSubmitting}>
                Create Project
              </Button>
            </div>
          </form>
        </Card>
      )}

      {deleteMutation.error && <ErrorAlert message={deleteMutation.error.message} />}

      {projects.length === 0 ? (
        <EmptyState
          title="No projects yet"
          description="Create your first project to generate an API key, register webhook endpoints, and ingest events."
          action={
            <Button onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" /> Create First Project
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <Card key={p.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/projects/${p.id}`}
                    className="font-semibold text-slate-900 hover:text-indigo-500 dark:text-white"
                  >
                    {p.name}
                  </Link>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-500 dark:bg-slate-800">
                    {p.slug}
                  </span>
                </div>
                <p className="mt-2 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                  {p.description || 'No description provided.'}
                </p>
              </div>

              <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <KeyRound className="h-3.5 w-3.5" /> {p._count?.apiKeys ?? 0} keys
                  </span>
                  <span>{p._count?.endpoints ?? 0} endpoints</span>
                  <span>{p._count?.events ?? 0} events</span>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-[11px] text-slate-400">
                    {formatShortDate(p.createdAt)}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (window.confirm(`Delete project "${p.name}"?`)) {
                          deleteMutation.mutate(p.id);
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    </Button>
                    <Link
                      to={`/projects/${p.id}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-500 hover:underline"
                    >
                      Open <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
