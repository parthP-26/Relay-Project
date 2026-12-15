import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { Bot, RefreshCw, Send, ShieldAlert, Sparkles } from 'lucide-react';
import { aiApi } from '../services/api.js';
import { Badge, Button, Card, ErrorAlert, Input } from '../components/ui.jsx';

const SUGGESTED_QUESTIONS = [
  'Why did my recent webhook deliveries fail?',
  'Which endpoints have the highest failure rate?',
  'How do I verify Relay HMAC-SHA256 webhook signatures?',
  'Explain the automatic retry policy and backoff intervals.',
];

export function AiAssistantPage() {
  const { projectId } = useParams();
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [syncNotice, setSyncNotice] = useState('');

  const askMutation = useMutation({
    mutationFn: (q) => aiApi.ask(projectId, { question: q }),
    onSuccess: (res, askedQuestion) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}`,
          question: askedQuestion,
          ...res.data,
        },
      ]);
      setQuestion('');
    },
  });

  const syncMutation = useMutation({
    mutationFn: () => aiApi.sync(projectId),
    onSuccess: (res) => {
      setSyncNotice(
        `Indexed ${res.data.indexedChunks} new chunks across ${res.data.syncedDocuments} documents.`
      );
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 3 || askMutation.isPending) return;
    askMutation.mutate(trimmed);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">Relay AI Assistant</h1>
            <Badge variant="info">Project-Scoped RAG</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Ask questions about your project&apos;s delivery failures, endpoint health, and webhook verification.
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          loading={syncMutation.isPending}
          onClick={() => {
            setSyncNotice('');
            syncMutation.mutate();
          }}
        >
          <RefreshCw className="h-3.5 w-3.5" /> Sync Project Logs
        </Button>
      </div>

      {syncNotice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-500">
          {syncNotice}
        </div>
      )}
      {syncMutation.error && <ErrorAlert message={syncMutation.error.message} />}
      {askMutation.error && <ErrorAlert message={askMutation.error.message} />}

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_QUESTIONS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => {
                setQuestion(prompt);
                askMutation.mutate(prompt);
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700 hover:border-indigo-500 hover:text-indigo-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            >
              <Sparkles className="h-3 w-3 text-indigo-500" />
              {prompt}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <div className="flex-1">
            <Input
              label="Ask Relay AI"
              placeholder="e.g. Why did event evt_101 fail?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
          </div>
          <Button type="submit" loading={askMutation.isPending}>
            <Send className="h-4 w-4" /> Ask
          </Button>
        </form>
      </Card>

      {messages.length === 0 ? (
        <Card className="p-8 text-center">
          <div className="mx-auto inline-flex rounded-full bg-indigo-500/10 p-3 text-indigo-500">
            <Bot className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-sm font-semibold">Read-Only Grounded Assistant</h2>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500 dark:text-slate-400">
            Retrieval is strictly scoped to this project. Secrets are redacted before indexing, and
            webhook payloads are isolated inside untrusted-data boundaries.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {messages.map((item) => (
            <Card key={item.id} className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-indigo-500">{item.question}</p>
                <div className="flex items-center gap-2">
                  {item.blockedReason && (
                    <Badge variant="danger">
                      <ShieldAlert className="mr-1 h-3 w-3" /> {item.blockedReason}
                    </Badge>
                  )}
                  {item.insufficientEvidence && !item.blockedReason && (
                    <Badge variant="warning">Insufficient Evidence</Badge>
                  )}
                </div>
              </div>

              <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                {item.answer}
              </div>

              {item.citations?.length > 0 && (
                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Sources Cited
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {item.citations.map((cit) => (
                      <Badge key={`${cit.sourceType}:${cit.sourceId}`} variant="neutral">
                        {cit.sourceType}:{cit.sourceId} — {cit.title}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
