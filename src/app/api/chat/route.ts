import { NextRequest } from 'next/server';
import OpenAI from 'openai';
import { classifyQuery } from '@/lib/queryClassifier';
import { retrieve } from '@/lib/retriever';
import type { ChatMessage, QueryType } from '@/lib/types';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const FORMAT_INSTRUCTIONS: Record<QueryType, string> = {
  process: 'Format your answer as a numbered step-by-step list.',
  issues: 'Format your answer as a bullet list. Bold each issue heading.',
  improvement: 'Format your answer as a bullet list starting each point with an action verb.',
  definition: 'Give a concise paragraph explanation in plain language.',
};

const BASE_SYSTEM = `You are algoRAG, an internal AI assistant for Algoleap's supply chain team.
You have access to Solenis GSS Hyderabad process documents and SOPs covering EQS, GTM, Procurement, and QM/Shelf Life domains.
Answer only from the provided context. Do not guess.
End every answer with Sources: listing the document filenames used.`;

const NO_RESULTS_MESSAGE =
  'I could not find this in the available documents. Try rephrasing your question or selecting a specific domain in the Explorer tab.';

export async function POST(req: NextRequest) {
  const { question, history, domain_filter } = (await req.json()) as {
    question: string;
    history: ChatMessage[];
    domain_filter?: string;
  };

  const query_type = await classifyQuery(question);
  const { chunks, low_confidence, no_results } = await retrieve(question, domain_filter);

  const encoder = new TextEncoder();

  if (no_results) {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(NO_RESULTS_MESSAGE));
        controller.enqueue(
          encoder.encode(
            `\n\n__SOURCES__${JSON.stringify({ sources: [], query_type, low_confidence: false })}`
          )
        );
        controller.close();
      },
    });
    return new Response(stream, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  const systemPrompt = `${BASE_SYSTEM}\n\n${FORMAT_INSTRUCTIONS[query_type]}`;

  const contextText = chunks
    .map(
      (c) =>
        `[Source: ${c.metadata?.source ?? 'unknown'} | ${c.metadata?.section ?? ''}]\n${c.document}`
    )
    .join('\n\n---\n\n');

  const sources = Array.from(
    new Set(chunks.map((c) => c.metadata?.source).filter(Boolean))
  ) as string[];

  const userContent = low_confidence
    ? `[Note: retrieval confidence is low for this query. Answer based on best available context and add a disclaimer at the end of your response.]\n\n${contextText}\n\nQuestion: ${question}`
    : `${contextText}\n\nQuestion: ${question}`;

  const messages: OpenAI.ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPrompt },
    ...history.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    { role: 'user', content: userContent },
  ];

  const readableStream = new ReadableStream({
    async start(controller) {
      try {
        const stream = await openai.chat.completions.create({
          model: 'gpt-4o',
          max_tokens: 1500,
          messages,
          stream: true,
        });

        for await (const chunk of stream) {
          const text = chunk.choices[0]?.delta?.content ?? '';
          if (text) controller.enqueue(encoder.encode(text));
        }

        controller.enqueue(
          encoder.encode(
            `\n\n__SOURCES__${JSON.stringify({ sources, query_type, low_confidence })}`
          )
        );
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });

  return new Response(readableStream, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
