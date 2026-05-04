'use client';

import { useEffect, useState } from 'react';
import type { StatusResponse } from '@/lib/types';

export default function Sidebar() {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchStatus = () => {
    setLoading(true);
    fetch('/api/status')
      .then((r) => r.json())
      .then((data: StatusResponse) => setStatus(data))
      .catch(console.error)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  return (
    <aside className="w-60 bg-[#0B1F3A] text-white flex flex-col h-screen shrink-0">
      {/* Header */}
      <div className="px-5 py-4 border-b border-white/10">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#00BFA6] flex items-center justify-center">
            <span className="text-white font-bold text-xs">A</span>
          </div>
          <h1 className="text-lg font-bold tracking-tight">algoRAG</h1>
        </div>
        <p className="text-xs text-white/50 mt-1 ml-9">Solenis GSS · Internal</p>
      </div>

      {/* Stats */}
      <div className="px-5 py-4 space-y-3 border-b border-white/10">
        <div className="flex justify-between items-center text-sm">
          <span className="text-white/50">Documents</span>
          <span className="font-semibold">
            {loading ? '—' : (status?.document_count ?? 0).toLocaleString()}
          </span>
        </div>
        <div className="flex justify-between items-center text-sm">
          <span className="text-white/50">Feedback</span>
          <span className="font-semibold">
            {loading ? '—' : (status?.feedback_count ?? 0).toLocaleString()}
          </span>
        </div>
        <div className="flex justify-between items-center text-sm">
          <span className="text-white/50">Status</span>
          {loading ? (
            <span className="text-white/30 text-xs">loading…</span>
          ) : (
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                status?.status === 'ready'
                  ? 'bg-[#00BFA6]/20 text-[#00BFA6]'
                  : 'bg-yellow-400/20 text-yellow-400'
              }`}
            >
              {status?.status ?? 'unknown'}
            </span>
          )}
        </div>
      </div>

      {/* Collection name */}
      {status?.collection_name && (
        <div className="px-5 py-3 border-b border-white/10">
          <p className="text-xs text-white/30">Collection</p>
          <p className="text-xs text-white/60 mt-0.5 font-mono truncate">
            {status.collection_name}
          </p>
        </div>
      )}

      {/* Domains */}
      <div className="px-5 py-4 border-b border-white/10">
        <p className="text-xs text-white/30 uppercase tracking-wider mb-3">Domains</p>
        {['GTM', 'Procurement', 'EQS', 'QM/Shelf Life'].map((domain) => (
          <div key={domain} className="flex items-center gap-2 py-1">
            <div className="w-1.5 h-1.5 rounded-full bg-[#00BFA6]" />
            <span className="text-sm text-white/70">{domain}</span>
          </div>
        ))}
      </div>

      <div className="flex-1" />

      {/* Re-ingest */}
      <div className="px-5 py-4">
        <button
          onClick={fetchStatus}
          className="w-full py-2 px-4 rounded-lg bg-[#00BFA6]/15 hover:bg-[#00BFA6]/25 text-[#00BFA6] text-sm font-medium transition-colors"
        >
          Refresh Status
        </button>
        <p className="text-xs text-white/25 mt-2 text-center">
          Run <code className="font-mono">npm run ingest</code> to index docs
        </p>
      </div>
    </aside>
  );
}
