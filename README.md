# algoRAG

Internal RAG application for Algoleap's supply chain team to query Solenis GSS Hyderabad SOPs and process documents.

## Local setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   Copy `.env.local` and fill in your keys:
   ```bash
   ANTHROPIC_API_KEY=sk-ant-...
   VOYAGE_API_KEY=pa-...
   CHROMA_COLLECTION_NAME=solenis_sops
   CHROMA_URL=http://localhost:8000
   FEEDBACK_FILE=./feedback.jsonl
   ```

3. **Start ChromaDB** (required for local operation)
   ```bash
   pip install chromadb
   chroma run --path ./chroma_data
   ```

4. **Drop documents into `/docs`**
   Maintain subfolder structure matching domain names (GTM, Procurement, EQS, QM/Shelf Life).
   Supported: `.pdf` `.docx` `.pptx` `.xlsx` `.txt`

5. **Ingest documents**
   ```bash
   npm run ingest
   # Dry-run (preview without writing):
   npm run ingest:dry
   ```

6. **Start dev server**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000

## Architecture

```
User question
     │
     ▼
classifyQuery()          ← Claude call 1 — max_tokens 50
     │ query_type (process | issues | improvement | definition)
     ▼
retrieve()
  ├─ embedQuery()        ← Voyage AI voyage-3
  ├─ ChromaDB query      ← top 10 by cosine similarity
  │   └─ confidence check (< 3 chunks above 0.65 → low_confidence)
  └─ rerankWithClaude()  ← Claude call 2 — returns 4 best indices
     │
     ▼
Chat API / Trace API
  ├─ Build system prompt (base + format directive from query_type)
  ├─ Prepend low-confidence note if needed
  └─ Claude call 3 — streaming (chat) or non-streaming (trace)
```

### Query type → format
| Type | Trigger | Format |
|------|---------|--------|
| `process` | workflow questions | numbered steps |
| `issues` | pain points, problems | bullet list with bold headers |
| `improvement` | recommendations | bullet list with action verbs |
| `definition` | explanations | short paragraph |

### Ingestion
- **PDF / DOCX / TXT**: RecursiveCharacterTextSplitter, ~600 tokens, 80 token overlap
- **PPTX**: one chunk per slide (text extracted via OOXML)
- **XLSX**: one chunk per sheet (headers + cell values)
- Each chunk prefixed with `Document: … | Folder: … | Section: … | Type: …` before embedding
- Batches of 20 with 500 ms delay

## Supported formats
`.pdf` `.docx` `.pptx` `.xlsx` `.txt`

## Vercel deployment

See `VERCEL_SWAP` comment in `/src/lib/chroma.ts`:
- Swap `ChromaClient` (local HTTP) → Chroma Cloud `HttpClient` or Supabase pgvector
- Swap `feedback.jsonl` → Vercel KV or Supabase table
- All other files (retriever, classifier, chat API) need no changes.
