export type QueryType = 'process' | 'issues' | 'improvement' | 'definition';

export interface ChunkMetadata {
  source: string;
  folder: string;
  doc_type: string;
  chunk_index: number;
  section: string;
  content_type: 'text' | 'table' | 'bullet';
  slide_number?: number;
  sheet_name?: string;
  char_count: number;
}

export interface Chunk {
  id: string;
  document: string;
  metadata: ChunkMetadata;
  distance?: number;
  similarity?: number;
}

export interface RetrievalResult {
  chunks: Chunk[];
  low_confidence: boolean;
  no_results: boolean;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface StreamMeta {
  sources: string[];
  query_type: QueryType;
  low_confidence: boolean;
}

export interface PipelineStage {
  name: string;
  description: string;
  latencyMs?: number;
  status: 'pending' | 'running' | 'done';
  extra?: string;
}

export interface TraceStage {
  name: string;
  latencyMs: number;
}

export interface TraceResponse {
  answer: string;
  sources: string[];
  query_type: QueryType;
  low_confidence: boolean;
  stages: TraceStage[];
  usage: { input_tokens: number; output_tokens: number };
  total_latency_ms: number;
  cost_usd: number;
}

export interface FeedbackEntry {
  question: string;
  answer: string;
  rating: 'up' | 'down';
  correction?: string;
  sources_used: string[];
  timestamp: string;
}

export interface StatusResponse {
  document_count: number;
  collection_name: string;
  status: 'ready' | 'empty';
  feedback_count: number;
}
