import { NextResponse } from 'next/server';
import * as fs from 'fs';
import * as path from 'path';
import { COLLECTION_NAME } from '@/lib/chroma';
import type { StatusResponse } from '@/lib/types';

const CHROMA_URL = process.env.CHROMA_URL ?? 'http://localhost:8000';
const CHROMA_BASE = `${CHROMA_URL}/api/v2/tenants/default_tenant/databases/default_database`;

function getFeedbackPath(): string {
  const envPath = process.env.FEEDBACK_FILE;
  if (envPath) {
    return path.isAbsolute(envPath) ? envPath : path.join(process.cwd(), envPath);
  }
  return path.join(process.cwd(), 'feedback.jsonl');
}

async function getChromaCount(): Promise<number> {
  // Resolve collection name → UUID, then fetch count directly via HTTP
  const colRes = await fetch(`${CHROMA_BASE}/collections?limit=50`);
  if (!colRes.ok) return 0;
  const cols = (await colRes.json()) as Array<{ id: string; name: string }>;
  const col = cols.find((c) => c.name === COLLECTION_NAME);
  if (!col) return 0;

  const countRes = await fetch(`${CHROMA_BASE}/collections/${col.id}/count`);
  if (!countRes.ok) return 0;
  return (await countRes.json()) as number;
}

export async function GET() {
  let document_count = 0;
  let status: 'ready' | 'empty' = 'empty';

  try {
    document_count = await getChromaCount();
    status = document_count > 0 ? 'ready' : 'empty';
  } catch {
    // ChromaDB not running
  }

  let feedback_count = 0;
  try {
    const content = fs.readFileSync(getFeedbackPath(), 'utf-8');
    feedback_count = content.split('\n').filter(Boolean).length;
  } catch {
    // Feedback file doesn't exist yet
  }

  const response: StatusResponse = {
    document_count,
    collection_name: COLLECTION_NAME,
    status,
    feedback_count,
  };

  return NextResponse.json(response);
}
