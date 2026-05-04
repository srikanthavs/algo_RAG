import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';
import { classifyQuery } from '@/lib/queryClassifier';
import { getCollection } from '@/lib/chroma';
import { embedDocumentBatch } from '@/lib/retriever';
import type { ChunkMetadata, Chunk, QueryType, TraceStage } from '@/lib/types';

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

// GPT-4o pricing per million tokens
const INPUT_COST_PER_M = 5.0;
const OUTPUT_COST_PER_M = 15.0;

export async function POST(req: NextRequest) {
  const { question } = (await req.json()) as { question: string };
  const stages: TraceStage[] = [];
  let t = performance.now();

  // Stage 1: query received
  const sanitised = question.trim().slice(0, 2000);
  stages.push({ name: 'query_received', latencyMs: Math.round(performance.now() - t) });
  t = performance.now();

  // Stage 2: query classification
  const query_type = await classifyQuery(sanitised);
  stages.push({ name: 'query_classification', latencyMs: Math.round(performance.now() - t) });
  t = performance.now();

  // Stage 3: embedding generation
  const [embedding] = await embedDocumentBatch([sanitised]);
  stages.push({ name: 'embedding_generation', latencyMs: Math.round(performance.now() - t) });
  t = performance.now();

  // Stage 4: vector retrieval
  const collection = await getCollection();
  const results = (await collection.query({
    queryEmbeddings: [embedding],
    nResults: 10,
    include: ['documents', 'metadatas', 'distances'],
  })) as {
    documents: string[][];
    metadatas: ChunkMetadata[][];
    distances: number[][];
    ids: string[][];
  };

  const documents = results.documents[0] ?? [];
  const metadatas = results.metadatas[0] ?? [];
  const distances = results.distances[0] ?? [];
  const ids = results.ids[0] ?? [];

  const chunks: Chunk[] = documents.map((doc, i) => ({
    id: ids[i] ?? `chunk_${i}`,
    document: doc ?? '',
    metadata: metadatas[i] as ChunkMetadata,
    distance: distances[i],
    similarity: 1 - (distances[i] ?? 1),
  }));

  const highConfidenceCount = chunks.filter((c) => (c.similarity ?? 0) >= 0.65).length;
  const low_confidence = highConfidenceCount < 3;
  const no_results = documents.length === 0;

  stages.push({ name: 'vector_retrieval', latencyMs: Math.round(performance.now() - t) });
  t = performance.now();

  // Stage 5: LLM re-ranking
  let reranked: Chunk[] = chunks.slice(0, 4);
  if (!no_results && chunks.length > 0) {
    const chunkList = chunks
      .map((c, i) => `[${i}] ${c.document.slice(0, 400)}`)
      .join('\n\n');

    const rerankResp = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      max_tokens: 50,
      messages: [
        {
          role: 'system',
          content:
            'You are a document relevance judge. Given a user question and a list of document chunks, select the indices of the 4 most relevant chunks. Criteria: relevance to the question, completeness of information, specificity. Respond ONLY with a JSON array of 4 indices, e.g. [0, 3, 5, 7]',
        },
        {
          role: 'user',
          content: `Question: ${sanitised}\n\nChunks:\n${chunkList}`,
        },
      ],
    });

    const raw = rerankResp.choices[0].message.content ?? '[]';
    const match = raw.match(/\[[\d,\s]+\]/);
    if (match) {
      const indices = (JSON.parse(match[0]) as number[]).filter(
        (i) => i >= 0 && i < chunks.length
      );
      reranked = indices.slice(0, 4).map((i) => chunks[i]);
    }
  }
  stages.push({ name: 'llm_reranking', latencyMs: Math.round(performance.now() - t) });
  t = performance.now();

  // Stage 6: prompt construction
  const systemPrompt = `${BASE_SYSTEM}\n\n${FORMAT_INSTRUCTIONS[query_type]}`;
  const contextText = reranked
    .map(
      (c) =>
        `[Source: ${c.metadata?.source ?? 'unknown'} | ${c.metadata?.section ?? ''}]\n${c.document}`
    )
    .join('\n\n---\n\n');
  const userContent = low_confidence
    ? `[Note: retrieval confidence is low. Answer based on best available context and add a disclaimer.]\n\n${contextText}\n\nQuestion: ${sanitised}`
    : `${contextText}\n\nQuestion: ${sanitised}`;
  stages.push({ name: 'prompt_construction', latencyMs: Math.round(performance.now() - t) });
  t = performance.now();

  // Stage 7: LLM inference (non-streaming for trace)
  let answer = 'No relevant documents found.';
  let inputTokens = 0;
  let outputTokens = 0;

  if (!no_results) {
    const inferResp = await openai.chat.completions.create({
      model: 'gpt-4o',
      max_tokens: 1500,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    });
    answer = inferResp.choices[0].message.content ?? '';
    inputTokens = inferResp.usage?.prompt_tokens ?? 0;
    outputTokens = inferResp.usage?.completion_tokens ?? 0;
  }

  stages.push({ name: 'llm_inference', latencyMs: Math.round(performance.now() - t) });
  t = performance.now();

  // Stage 8: source citation
  const sources = Array.from(
    new Set(reranked.map((c) => c.metadata?.source).filter(Boolean))
  ) as string[];
  stages.push({ name: 'source_citation', latencyMs: Math.round(performance.now() - t) });

  const total_latency_ms = stages.reduce((s, st) => s + st.latencyMs, 0);
  const cost_usd =
    (inputTokens / 1_000_000) * INPUT_COST_PER_M +
    (outputTokens / 1_000_000) * OUTPUT_COST_PER_M;

  return NextResponse.json({
    answer,
    sources,
    query_type,
    low_confidence,
    stages,
    usage: { input_tokens: inputTokens, output_tokens: outputTokens },
    total_latency_ms,
    cost_usd,
  });
}
