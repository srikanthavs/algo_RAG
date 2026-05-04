'use client';

import { useEffect, useRef, useState } from 'react';
import type { QueryType, StreamMeta } from '@/lib/types';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  sources?: string[];
  low_confidence?: boolean;
  query_type?: QueryType;
  feedback?: 'up' | 'down' | null;
  correctionOpen?: boolean;
  correction?: string;
}

const STARTERS = [
  'What is the GTM process for new product launches?',
  'How are safety incidents escalated and investigated?',
  'What quality control checks are required before batch release?',
  'Explain the procurement process for raw materials.',
];

const SOURCE_COLORS: Record<string, string> = {};
const PALETTE = ['bg-blue-100 text-blue-700', 'bg-purple-100 text-purple-700', 'bg-green-100 text-green-700', 'bg-orange-100 text-orange-700'];
let colorIdx = 0;
function sourceColor(src: string): string {
  if (!SOURCE_COLORS[src]) {
    SOURCE_COLORS[src] = PALETTE[colorIdx % PALETTE.length];
    colorIdx++;
  }
  return SOURCE_COLORS[src];
}

export default function QuickSearch() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const submit = async (question: string) => {
    const q = question.trim();
    if (!q || isTyping) return;

    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    setIsTyping(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          history: messages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok) throw new Error('Chat API failed');

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let accumulated = '';

      // Add placeholder assistant message
      setIsTyping(false);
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
      setIsTyping(false);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Something went wrong. Please try again.', sources: [] },
      ]);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submit(input);
    }
  };

  const sendFeedback = async (msgIdx: number, rating: 'up' | 'down') => {
    const msg = messages[msgIdx];
    if (!msg) return;
    const userMsg = messages[msgIdx - 1];

    setMessages((prev) =>
      prev.map((m, i) =>
        i === msgIdx ? { ...m, feedback: rating, correctionOpen: rating === 'down' } : m
      )
    );

    if (rating === 'up') {
      await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: userMsg?.content ?? '',
          answer: msg.content,
          rating,
          sources_used: msg.sources ?? [],
        }),
      });
    }
  };

  const submitCorrection = async (msgIdx: number) => {
    const msg = messages[msgIdx];
    if (!msg) return;
    const userMsg = messages[msgIdx - 1];

    await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: userMsg?.content ?? '',
        answer: msg.content,
        rating: 'down',
        correction: msg.correction,
        sources_used: msg.sources ?? [],
      }),
    });

    setMessages((prev) =>
      prev.map((m, i) =>
        i === msgIdx ? { ...m, correctionOpen: false } : m
      )
    );
  };

  return (
    <div className="flex flex-col h-full">
      {/* Chat history */}
      <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full pb-8">
            <div className="w-12 h-12 rounded-2xl bg-[#0B1F3A] flex items-center justify-center mb-4">
              <span className="text-[#00BFA6] font-bold text-lg">A</span>
            </div>
            <h2 className="text-lg font-semibold text-gray-700 mb-1">algoRAG Quick Search</h2>
            <p className="text-sm text-gray-400 mb-6 text-center max-w-sm">
              Ask questions about Solenis GSS SOPs and process documents
            </p>
            <div className="grid grid-cols-2 gap-2 w-full max-w-lg">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  onClick={() => void submit(s)}
                  className="p-3 text-left text-sm text-gray-600 bg-white border border-gray-200 rounded-xl hover:border-[#00BFA6] hover:text-[#0B1F3A] transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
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

                {/* Sources */}
                {msg.sources && msg.sources.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 px-1">
                    {msg.sources.map((src) => (
                      <span
                        key={src}
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${sourceColor(src)}`}
                        title={src}
                      >
                        {src.length > 28 ? src.slice(0, 25) + '…' : src}
                      </span>
                    ))}
                  </div>
                )}

                {/* Low confidence badge */}
                {msg.low_confidence && (
                  <div className="px-1">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 border border-amber-200 rounded-full text-xs text-amber-700">
                      ⚠ Answer based on limited context
                    </span>
                  </div>
                )}

                {/* Feedback buttons */}
                {msg.content && (
                  <div className="flex items-center gap-2 px-1">
                    <button
                      onClick={() => void sendFeedback(i, 'up')}
                      className={`p-1.5 rounded-lg text-sm transition-colors ${
                        msg.feedback === 'up'
                          ? 'bg-green-100 text-green-600'
                          : 'text-gray-400 hover:text-green-500 hover:bg-green-50'
                      }`}
                      title="Helpful"
                    >
                      👍
                    </button>
                    <button
                      onClick={() => void sendFeedback(i, 'down')}
                      className={`p-1.5 rounded-lg text-sm transition-colors ${
                        msg.feedback === 'down'
                          ? 'bg-red-100 text-red-600'
                          : 'text-gray-400 hover:text-red-400 hover:bg-red-50'
                      }`}
                      title="Not helpful"
                    >
                      👎
                    </button>
                  </div>
                )}

                {/* Correction field */}
                {msg.correctionOpen && (
                  <div className="px-1 space-y-2">
                    <textarea
                      placeholder="What was wrong? (optional)"
                      value={msg.correction ?? ''}
                      onChange={(e) =>
                        setMessages((prev) =>
                          prev.map((m, idx) =>
                            idx === i ? { ...m, correction: e.target.value } : m
                          )
                        )
                      }
                      rows={2}
                      className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 resize-none focus:outline-none focus:ring-2 focus:ring-[#00BFA6]/40"
                    />
                    <button
                      onClick={() => void submitCorrection(i)}
                      className="text-xs px-3 py-1.5 bg-[#0B1F3A] text-white rounded-lg hover:bg-[#0B1F3A]/80 transition-colors"
                    >
                      Submit correction
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {/* Typing indicator */}
        {isTyping && (
          <div className="flex justify-start">
            <div className="bg-white border border-gray-200 rounded-2xl rounded-bl-sm px-4 py-3 shadow-sm">
              <div className="flex gap-1.5 items-center h-4">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="w-2 h-2 rounded-full bg-[#00BFA6] typing-dot"
                    style={{ animationDelay: `${i * 0.2}s` }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input bar */}
      <div className="border-t border-gray-200 bg-white px-4 py-3">
        <div className="flex gap-2 items-end max-w-4xl mx-auto">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about a SOP, process, or procedure…"
            rows={1}
            className="flex-1 resize-none rounded-xl border border-gray-200 px-4 py-2.5 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#00BFA6]/40 focus:border-[#00BFA6] max-h-32 overflow-y-auto"
            style={{ minHeight: 42 }}
          />
          <button
            onClick={() => void submit(input)}
            disabled={!input.trim() || isTyping}
            className="shrink-0 px-4 py-2.5 rounded-xl bg-[#00BFA6] hover:bg-[#00BFA6]/90 text-white text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Search
          </button>
        </div>
        <p className="text-center text-xs text-gray-400 mt-1.5">Enter to send · Shift+Enter for new line</p>
      </div>
    </div>
  );
}
