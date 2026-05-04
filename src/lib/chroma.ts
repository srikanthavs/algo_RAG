// ─── VERCEL_SWAP ───────────────────────────────────────────────────
// ChromaDB persistent works locally only.
// For Vercel: swap to Chroma Cloud (HttpClient) or Supabase pgvector.
// feedback.jsonl → swap to Vercel KV or Supabase table for production.
// All other files (retriever, classifier, chat API) need no changes.
// ──────────────────────────────────────────────────────────────────

import { ChromaClient } from 'chromadb';

const CHROMA_URL = process.env.CHROMA_URL ?? 'http://localhost:8000';
const COLLECTION_NAME = process.env.CHROMA_COLLECTION_NAME ?? 'solenis_sops';

let client: ChromaClient | null = null;

function getClient(): ChromaClient {
  if (!client) {
    client = new ChromaClient({ path: CHROMA_URL });
  }
  return client;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getCollection(): Promise<any> {
  const c = getClient();
  return c.getOrCreateCollection({
    name: COLLECTION_NAME,
    metadata: { 'hnsw:space': 'cosine' },
  });
}

export { COLLECTION_NAME };
