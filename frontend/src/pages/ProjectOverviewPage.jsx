import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, KeyRound, Webhook, Zap } from 'lucide-react';
import { deliveriesApi, projectsApi } from '../services/api.js';
import { Badge, Button, Card, ErrorAlert, LoadingState, StatCard } from '../components/ui.jsx';
import { DeliveryVolumeChart, EventTypesChart } from '../components/AnalyticsCharts.jsx';
import { formatDateTime, getStatusVariant } from '../utils/format.js';

export function ProjectOverviewPage() {
  const { projectId } = useParams();
  const [days, setDays] = useState(30);
  const fromIso = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const projectQuery = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.get(projectId),
  });
  const analyticsQuery = useQuery({
    queryKey: ['analytics', projectId, days],
    queryFn: () => deliveriesApi.analytics(projectId, { from: fromIso }),
  });

  if (projectQuery.isLoading || analyticsQuery.isLoading) {
    return <LoadingState label="Loading project overview..." />;
  }
  if (projectQuery.error) return <ErrorAlert message={projectQuery.error.message} />;
  if (analyticsQuery.error) return <ErrorAlert message={analyticsQuery.error.message} />;

  const project = projectQuery.data?.data?.project;
  const analytics = analyticsQuery.data?.data?.analytics || {};
  const summary = analytics.summary || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight">{project?.name}</h1>
            <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-500 dark:bg-slate-800">
              {project?.slug}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {project?.description || 'Real-time event delivery overview and analytics.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Analytics range"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
          >
            <option value={1}>Last 24h</option>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
          </select>
          <Link to={`/projects/${projectId}/keys`}>
            <Button variant="secondary" size="sm">
              <KeyRound className="h-3.5 w-3.5" /> API Keys
            </Button>
          </Link>
          <Link to={`/projects/${projectId}/endpoints`}>
            <Button size="sm">
              <Webhook className="h-3.5 w-3.5" /> Endpoints
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Events Received" value={summary.totalEvents ?? 0} icon={Zap} />
        <StatCard
          label="Success Rate"
          value={`${summary.successRate ?? 0}%`}
          subtext={`${summary.successfulDeliveries ?? 0} succeeded`}
          icon={CheckCircle2}
        />
        <StatCard
          label="Failed Deliveries"
          value={summary.failedDeliveries ?? 0}
          subtext={`${summary.pendingDeliveries ?? 0} pending`}
          icon={AlertTriangle}
        />
        <StatCard
          label="Avg Response Time"
          value={`${summary.avgResponseTimeMs ?? 0} ms`}
          icon={Clock}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <DeliveryVolumeChart data={analytics.volumeOverTime || []} />
        <EventTypesChart data={analytics.topEventTypes || []} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="overflow-x-auto p-5">
          <h3 className="mb-3 text-sm font-semibold">Endpoint Performance</h3>
          {!analytics.endpointPerformance?.length ? (
            <p className="text-xs text-slate-500">No webhook endpoints registered yet.</p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 uppercase text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3">URL</th>
                  <th className="py-2 pr-3">OK</th>
                  <th className="py-2 pr-3">Fail</th>
                  <th className="py-2">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {analytics.endpointPerformance.map((ep) => (
                  <tr key={ep.endpointId}>
                    <td className="max-w-[200px] truncate py-2 pr-3 font-mono">{ep.url}</td>
                    <td className="py-2 pr-3 text-emerald-500">{ep.succeeded}</td>
                    <td className="py-2 pr-3 text-rose-500">{ep.failed}</td>
                    <td className="py-2 font-medium">{ep.successRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Recent Failed Deliveries</h3>
            <Link
              to={`/projects/${projectId}/deliveries?status=FAILED`}
              className="text-xs font-medium text-indigo-500 hover:underline"
            >
              View logs
            </Link>
          </div>
          {!analytics.recentFailedDeliveries?.length ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No failed deliveries recorded in this window.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {analytics.recentFailedDeliveries.slice(0, 5).map((d) => (
                <Link
                  key={d.id}
                  to={`/projects/${projectId}/deliveries?deliveryId=${d.id}`}
                  className="flex items-center justify-between gap-3 py-2.5 hover:opacity-80"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-xs font-medium">
                      {d.event?.eventType || d.eventId}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      {d.endpoint?.url} • {formatDateTime(d.updatedAt)}
                    </p>
                  </div>
                  <Badge variant={getStatusVariant(d.status)}>{d.status}</Badge>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
