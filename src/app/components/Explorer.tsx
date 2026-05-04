'use client';

import { useState } from 'react';
import type { QueryType, StreamMeta } from '@/lib/types';

interface DomainConfig {
  id: string;
  label: string;
  description: string;
  questions: string[];
  color: string;
  bgColor: string;
}

const DOMAINS: DomainConfig[] = [
  {
    id: 'GTM',
    label: 'GTM',
    description: 'Global Trade Management SOPs',
    color: 'text-blue-700',
    bgColor: 'bg-blue-50 border-blue-200',
    questions: [
      'How is an AEB LTSD shipment processed?',
      'What are the steps for Cassport invoice processing in NA?',
      'Explain the Farrow US invoice processing workflow.',
      'What are the key issues and improvement opportunities in the GTM process?',
    ],
  },
  {
    id: 'Procurement',
    label: 'Procurement',
    description: 'PR, PO, OA & Source List SOPs',
    color: 'text-emerald-700',
    bgColor: 'bg-emerald-50 border-emerald-200',
    questions: [
      'What is the PR to PO process checklist?',
      'How is an Outline Agreement (OA) created or updated in SAP?',
      'What are the steps to create a Source List in SAP?',
      'How is a Purchase Order created or updated?',
    ],
  },
  {
    id: 'EQS',
    label: 'EQS',
    description: 'Equipment & Query Support SOPs',
    color: 'text-orange-700',
    bgColor: 'bg-orange-50 border-orange-200',
    questions: [
      'What are the steps to create a Purchase Order in SAP for EMEA?',
      'How is a Goods Receipt processed in EMEA?',
      'What is the workflow for ERF and GEER follow-up and closure?',
      'How is an order confirmation done for the NA region?',
    ],
  },
  {
    id: 'QM/Shelf Life',
    label: 'QM / Shelf Life',
    description: 'Quality management & shelf life process',
    color: 'text-purple-700',
    bgColor: 'bg-purple-50 border-purple-200',
    questions: [
      'What are the key issues in the QM shelf life process?',
      'What are the improvement opportunities for QM shelf life management?',
      'How is shelf life managed for products at Solenis GSS Hyderabad?',
      'What is the overall QM shelf life process overview?',
    ],
  },
];

interface ExplorerMessage {
  role: 'user' | 'assistant';
  content: string;
  sources?: string[];
  low_confidence?: boolean;
  query_type?: QueryType;
}

export default function Explorer() {
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ExplorerMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const activeDomain = DOMAINS.find((d) => d.id === selectedDomain);

  const submit = async (question: string) => {
    const q = question.trim();
    if (!q || isLoading) return;

    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    setIsLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          history: messages.map((m) => ({ role: m.role, content: m.content })),
          domain_filter: selectedDomain ?? undefined,
        }),
      });

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let accumulated = '';

      setIsLoading(false);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: '', sources: [], low_confidence: false },
      ]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        accumulated += decoder.decode(value, { stream: true });

        const markerIdx = accumulated.indexOf('__SOURCES__');
        if (markerIdx !== -1) {
          const textPart = accumulated.slice(0, markerIdx).replace(/\n\n$/, '');
          const metaStr = accumulated.slice(markerIdx + '__SOURCES__'.length);
          let meta: StreamMeta = { sources: [], query_type: 'definition', low_confidence: false };
          try {
            meta = JSON.parse(metaStr) as StreamMeta;
          } catch {}

          setMessages((prev) => {
            const updated = [...prev];
            updated[updated.length - 1] = {
              ...updated[updated.length - 1],
              content: textPart,
              sources: meta.sources,
              low_confidence: meta.low_confidence,
              query_type: meta.query_type,
            };
            return updated;
          });
          break;
        } else {
          setMessages((prev) => {
            const updated = [...prev];
            if (updated.length > 0 && updated[updated.length - 1].role === 'assistant') {
              updated[updated.length - 1] = { ...updated[updated.length - 1], content: accumulated };
            }
            return updated;
          });
        }
      }
    } catch {
      setIsLoading(false);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Something went wrong. Please try again.', sources: [] },
      ]);
    }
  };

  return (
    <div className="flex h-full">
      {/* Left panel — domain cards */}
      <div className="w-72 border-r border-gray-200 bg-white p-4 flex flex-col gap-3 overflow-y-auto shrink-0">
        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Select Domain</p>
        {DOMAINS.map((domain) => (
          <button
            key={domain.id}
            onClick={() => {
              setSelectedDomain(domain.id === selectedDomain ? null : domain.id);
              setMessages([]);
            }}
            className={`w-full text-left p-3 rounded-xl border-2 transition-all ${
              selectedDomain === domain.id
                ? 'border-[#00BFA6] bg-[#00BFA6]/5 shadow-sm'
                : 'border-gray-100 bg-gray-50 hover:border-gray-200'
            }`}
          >
            <p className={`font-semibold text-sm ${domain.color}`}>{domain.label}</p>
            <p className="text-xs text-gray-500 mt-0.5">{domain.description}</p>
          </button>
        ))}

        {/* Curated questions */}
        {activeDomain && (
          <div className="mt-2">
            <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
              Suggested Questions
            </p>
            <div className="space-y-1.5">
              {activeDomain.questions.map((q) => (
                <button
                  key={q}
                  onClick={() => setInput(q)}
                  className={`w-full text-left text-xs px-3 py-2 rounded-lg border transition-colors ${activeDomain.bgColor} hover:opacity-80`}
                >
                  <span className={activeDomain.color}>{q}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right panel — chat */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <div className="text-4xl mb-3">🔍</div>
              <p className="text-gray-500 text-sm">
                {selectedDomain
                  ? `Ask anything about ${selectedDomain} processes and SOPs`
                  : 'Select a domain on the left to filter your search'}
              </p>
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              {msg.role === 'user' ? (
                <div className="max-w-[70%] px-4 py-2.5 rounded-2xl rounded-br-sm bg-[#0B1F3A] text-white text-sm leading-relaxed">
                  {msg.content}
                </div>
              ) : (
                <div className="max-w-[80%] space-y-2">
                  <div className="bg-white border border-gray-200 rounded-2xl rounded-bl-sm px-4 py-3 text-sm text-gray-800 leading-relaxed whitespace-pre-wrap shadow-sm">
                    {msg.content || <span className="text-gray-300 italic">Generating…</span>}
                  </div>
                  {msg.sources && msg.sources.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 px-1">
                      {msg.sources.map((src) => (
                        <span
                          key={src}
                          className="px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600"
                          title={src}
                        >
                          {src.length > 28 ? src.slice(0, 25) + '…' : src}
                        </span>
                      ))}
                    </div>
                  )}
                  {msg.low_confidence && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 border border-amber-200 rounded-full text-xs text-amber-700 ml-1">
                      ⚠ Answer based on limited context
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="flex justify-start">
              <div className="bg-white border border-gray-200 rounded-2xl px-4 py-3 shadow-sm">
                <div className="flex gap-1.5 items-center h-4">
                  {[0, 1, 2].map((j) => (
                    <span key={j} className="w-2 h-2 rounded-full bg-[#00BFA6] typing-dot" />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Input */}
        <div className="border-t border-gray-200 bg-white px-4 py-3">
          {selectedDomain && (
            <div className="mb-2">
              <span className="text-xs px-2 py-0.5 rounded-full bg-[#00BFA6]/10 text-[#00BFA6] font-medium">
                Searching in: {selectedDomain}
              </span>
            </div>
          )}
          <div className="flex gap-2 items-end">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submit(input);
              }}
              placeholder={
                selectedDomain
                  ? `Ask about ${selectedDomain}…`
                  : 'Select a domain first, then ask a question…'
              }
              className="flex-1 rounded-xl border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#00BFA6]/40 focus:border-[#00BFA6]"
            />
            <button
              onClick={() => void submit(input)}
              disabled={!input.trim() || isLoading}
              className="shrink-0 px-4 py-2.5 rounded-xl bg-[#00BFA6] hover:bg-[#00BFA6]/90 text-white text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Ask
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
