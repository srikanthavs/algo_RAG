'use client';

import { useState } from 'react';
import type { TraceResponse, PipelineStage } from '@/lib/types';

const STAGE_META: { name: string; description: string }[] = [
  { name: 'query_received', description: 'Input sanitisation & logging' },
  { name: 'query_classification', description: 'Detect intent: process / issues / improvement / definition' },
  { name: 'embedding_generation', description: 'Voyage AI voyage-3 embedding' },
  { name: 'vector_retrieval', description: 'ChromaDB cosine similarity search — top 10' },
  { name: 'llm_reranking', description: 'Claude selects 4 most relevant chunks' },
  { name: 'prompt_construction', description: 'Build system + user message with format directive' },
  { name: 'llm_inference', description: 'Claude answer generation' },
  { name: 'source_citation', description: 'Extract source filenames from chunks' },
];

const QUERY_TYPE_BADGE: Record<string, string> = {
  process: 'bg-blue-100 text-blue-700',
  issues: 'bg-red-100 text-red-700',
  improvement: 'bg-green-100 text-green-700',
  definition: 'bg-purple-100 text-purple-700',
};

function StageCard({ stage, result }: { stage: typeof STAGE_META[0]; result?: TraceResponse['stages'][0] }) {
  const isDone = !!result;
  const isRunning = !isDone;
  void isRunning;

  return (
    <div
      className={`bg-white rounded-xl border p-4 transition-all ${
        isDone ? 'border-[#00BFA6]/40 shadow-sm' : 'border-gray-200'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`mt-0.5 w-3 h-3 rounded-full shrink-0 transition-colors ${
            isDone ? 'bg-[#00BFA6]' : 'bg-gray-200'
          }`}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-gray-800 capitalize">
              {stage.name.replace(/_/g, ' ')}
            </p>
            {isDone && (
              <span className="text-xs text-[#00BFA6] font-mono shrink-0">
                {result.latencyMs} ms
              </span>
            )}
          </div>
          <p className="text-xs text-gray-400 mt-0.5">{stage.description}</p>
          {isDone && (
            <div className="mt-2 h-1 bg-gray-100 rounded-full overflow-hidden">
              <div className="h-full bg-[#00BFA6] progress-bar-animate rounded-full" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PipelineVisualizer() {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TraceResponse | null>(null);
  const [runningStage, setRunningStage] = useState<string | null>(null);
  void runningStage;

  const run = async () => {
    const q = question.trim();
    if (!q || loading) return;

    setLoading(true);
    setResult(null);
    setRunningStage('query_received');

    try {
      const res = await fetch('/api/chat-trace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q }),
      });

      const data = (await res.json()) as TraceResponse;
      setResult(data);
    } catch {
      // silent — show error state via result being null
    } finally {
      setLoading(false);
      setRunningStage(null);
    }
  };

  const stageMap = new Map(result?.stages.map((s) => [s.name, s]) ?? []);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header / input */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-2xl">
          <h2 className="text-sm font-semibold text-gray-700 mb-3">
            Pipeline Trace — measure latency at every stage
          </h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void run(); }}
              placeholder="Enter a question to trace through the full pipeline…"
              className="flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#00BFA6]/40 focus:border-[#00BFA6]"
            />
            <button
              onClick={() => void run()}
              disabled={!question.trim() || loading}
              className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#0B1F3A]/80 text-white text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? 'Running…' : 'Run'}
            </button>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        <div className="max-w-2xl space-y-3">
          {/* Stage cards */}
          {STAGE_META.map((meta) => (
            <StageCard key={meta.name} stage={meta} result={stageMap.get(meta.name)} />
          ))}

          {/* Loading indicator */}
          {loading && (
            <div className="flex items-center gap-3 px-2 py-1">
              <div className="flex gap-1">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="w-2 h-2 rounded-full bg-[#00BFA6] typing-dot" />
                ))}
              </div>
              <span className="text-sm text-gray-400">Running pipeline…</span>
            </div>
          )}

          {/* Metrics */}
          {result && !loading && (
            <div className="mt-6 space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <MetricCard
                  label="Total Latency"
                  value={`${(result.total_latency_ms / 1000).toFixed(2)}s`}
                  accent
                />
                <MetricCard
                  label="Query Type"
                  value={
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-semibold ${QUERY_TYPE_BADGE[result.query_type] ?? 'bg-gray-100 text-gray-600'}`}
                    >
                      {result.query_type}
                    </span>
                  }
                />
                <MetricCard label="Input Tokens" value={result.usage.input_tokens.toLocaleString()} />
                <MetricCard label="Output Tokens" value={result.usage.output_tokens.toLocaleString()} />
                <MetricCard label="Cost" value={`$${result.cost_usd.toFixed(6)}`} />
                <MetricCard
                  label="Confidence"
                  value={
                    <span className={result.low_confidence ? 'text-amber-600' : 'text-emerald-600'}>
                      {result.low_confidence ? 'Low' : 'OK'}
                    </span>
                  }
                />
              </div>

              {/* Answer preview */}
              {result.answer && (
                <div className="bg-white border border-gray-200 rounded-xl p-4">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                    Answer Preview
                  </p>
                  <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed line-clamp-6">
                    {result.answer}
                  </p>
                  {result.sources.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-3">
                      {result.sources.map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-600"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-3 ${accent ? 'border-[#00BFA6]/30 bg-[#00BFA6]/5' : 'border-gray-200 bg-white'}`}
    >
      <p className="text-xs text-gray-400">{label}</p>
      <p className={`text-base font-semibold mt-0.5 ${accent ? 'text-[#00BFA6]' : 'text-gray-800'}`}>
        {value}
      </p>
    </div>
  );
}
