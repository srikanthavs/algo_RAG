import OpenAI from 'openai';
import { getCollection } from './chroma';
import type { Chunk, ChunkMetadata, RetrievalResult } from './types';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const LOW_CONFIDENCE_THRESHOLD = 0.65;
const TOP_K = 10;
const RERANK_TOP = 4;
const EMBED_MODEL = 'text-embedding-3-small';

// Maps Explorer domain IDs to the folder values stored in ChromaDB during ingest.
// null = no folder filter (QM docs live at root level, not in a subfolder).
const DOMAIN_TO_FOLDER: Record<string, string | null> = {
  GTM: "GTM SOP's",
  EQS: "EQS SOP's",
  Procurement: "Procurement SOP's",
  'QM/Shelf Life': null,
};

async function embedText(text: string): Promise<number[]> {
  const response = await openai.embeddings.create({
    model: EMBED_MODEL,
    input: text,
  });
  return response.data[0].embedding;
}

async function rerankWithGPT(question: string, chunks: Chunk[]): Promise<Chunk[]> {
  const chunkList = chunks
    .map((c, i) => `[${i}] ${c.document.slice(0, 400)}`)
    .join('\n\n');

  const response = await openai.chat.completions.create({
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
        content: `Question: ${question}\n\nChunks:\n${chunkList}`,
      },
    ],
  });

  const raw = response.choices[0].message.content ?? '[]';
  let indices: number[] = [];
  try {
    const match = raw.match(/\[[\d,\s]+\]/);
    if (match) {
      indices = JSON.parse(match[0]) as number[];
    }
  } catch {
    indices = [0, 1, 2, 3].slice(0, Math.min(RERANK_TOP, chunks.length));
  }

  return indices
    .filter((i) => typeof i === 'number' && i >= 0 && i < chunks.length)
    .slice(0, RERANK_TOP)
    .map((i) => chunks[i]);
}

export async function retrieve(
  question: string,
  domain_filter?: string
): Promise<RetrievalResult> {
  const embedding = await embedText(question);
  const collection = await getCollection();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const queryParams: Record<string, any> = {
    queryEmbeddings: [embedding],
    nResults: TOP_K,
    include: ['documents', 'metadatas', 'distances'],
  };

  if (domain_filter) {
    const folder = DOMAIN_TO_FOLDER[domain_filter];
    if (folder !== undefined && folder !== null) {
      queryParams.where = { folder: { $eq: folder } };
    }
  }

  const results = (await collection.query(queryParams)) as {
    documents: string[][];
    metadatas: ChunkMetadata[][];
    distances: number[][];
    ids: string[][];
  };

  const documents = results.documents[0] ?? [];
  const metadatas = results.metadatas[0] ?? [];
  const distances = results.distances[0] ?? [];
  const ids = results.ids[0] ?? [];

  if (documents.length === 0) {
    return { chunks: [], low_confidence: false, no_results: true };
  }

  const chunks: Chunk[] = documents.map((doc, i) => ({
    id: ids[i] ?? `chunk_${i}`,
    document: doc ?? '',
    metadata: metadatas[i] as ChunkMetadata,
    distance: distances[i],
    similarity: 1 - (distances[i] ?? 1),
  }));

  const highConfidenceCount = chunks.filter(
    (c) => (c.similarity ?? 0) >= LOW_CONFIDENCE_THRESHOLD
  ).length;

  const low_confidence = highConfidenceCount < 3;
  const reranked = await rerankWithGPT(question, chunks);

  return { chunks: reranked, low_confidence, no_results: false };
}

export async function embedDocumentBatch(texts: string[]): Promise<number[][]> {
  const response = await openai.embeddings.create({
    model: EMBED_MODEL,
    input: texts,
  });
  return response.data
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding);
}
