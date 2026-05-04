import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

// Load .env.local for the script environment
dotenv.config({ path: path.join(process.cwd(), '.env.local') });

import { ChromaClient } from 'chromadb';
import OpenAI from 'openai';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';

// ─── config ────────────────────────────────────────────────────────
const DOCS_DIR = path.join(process.cwd(), 'docs');
const CHROMA_URL = process.env.CHROMA_URL ?? 'http://localhost:8000';
const COLLECTION_NAME = process.env.CHROMA_COLLECTION_NAME ?? 'solenis_sops';
const EMBED_MODEL = 'text-embedding-3-small';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const BATCH_SIZE = 100;
const BATCH_DELAY_MS = 200;
const isDryRun = process.argv.includes('--dry-run');

// ─── types ─────────────────────────────────────────────────────────
interface ChunkRecord {
  id: string;
  text: string;
  prefixed: string;
  metadata: Record<string, string | number | boolean>;
}

// ─── helpers ───────────────────────────────────────────────────────
function allFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) files.push(...allFiles(full));
    else files.push(full);
  }
  return files;
}

function relFolder(filePath: string): string {
  const rel = path.relative(DOCS_DIR, filePath);
  const parts = rel.split(path.sep);
  return parts.length > 1 ? parts[0] : '';
}

function detectContentType(text: string): 'text' | 'table' | 'bullet' {
  const lines = text.split('\n').filter((l) => l.trim());
  if (lines.some((l) => l.includes('\t') || (l.split('|').length > 2))) return 'table';
  const bulletLines = lines.filter((l) => /^[-•*]/.test(l.trim()));
  if (bulletLines.length >= 3) return 'bullet';
  return 'text';
}

function extractSection(text: string): string {
  const lines = text.split('\n').filter((l) => l.trim());
  const first = lines[0]?.trim() ?? '';
  if (
    first.length > 3 &&
    first.length < 100 &&
    (first === first.toUpperCase() ||
      first.endsWith(':') ||
      /^[A-Z0-9][^.!?]*$/.test(first))
  ) {
    return first;
  }
  const words = first.split(/\s+/).slice(0, 6).join(' ');
  return `Inferred: ${words}`;
}

function prefixChunk(
  text: string,
  source: string,
  folder: string,
  section: string,
  contentType: string
): string {
  return `Document: ${source} | Folder: ${folder} | Section: ${section} | Type: ${contentType}\n\n${text}`;
}

async function embedBatch(texts: string[]): Promise<number[][]> {
  const response = await openai.embeddings.create({
    model: EMBED_MODEL,
    input: texts,
  });
  return response.data
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding);
}

async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ─── parsers ───────────────────────────────────────────────────────
async function parsePdf(filePath: string): Promise<string> {
  const buffer = fs.readFileSync(filePath);
  const result = await pdfParse(buffer);
  return result.text;
}

async function parseDocx(filePath: string): Promise<string> {
  const result = await mammoth.extractRawText({ path: filePath });
  return result.value;
}

async function parsePptxSlides(filePath: string): Promise<string[]> {
  const buffer = fs.readFileSync(filePath);
  const zip = await JSZip.loadAsync(buffer);

  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => {
      const numA = parseInt((a.match(/\d+/) ?? ['0'])[0]);
      const numB = parseInt((b.match(/\d+/) ?? ['0'])[0]);
      return numA - numB;
    });

  const slides: string[] = [];
  for (const slideFile of slideFiles) {
    const xml = await zip.files[slideFile].async('string');
    const textMatches = xml.match(/<a:t[^>]*>([^<]*)<\/a:t>/g) ?? [];
    const text = textMatches
      .map((m) => m.replace(/<[^>]+>/g, ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) slides.push(text);
  }

  return slides;
}

function parseXlsx(filePath: string): Array<{ text: string; sheetName: string }> {
  const workbook = XLSX.readFile(filePath);
  return workbook.SheetNames.map((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    const range = XLSX.utils.decode_range(sheet['!ref'] ?? 'A1:A1');
    const headers: string[] = [];
    for (let col = range.s.c; col <= range.e.c; col++) {
      const cellRef = XLSX.utils.encode_cell({ r: range.s.r, c: col });
      const cell = sheet[cellRef];
      if (cell?.v != null) headers.push(String(cell.v));
    }
    const rows = XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1 });
    const cellValues = (rows as unknown[][]).flat().filter((v) => v != null && String(v).trim()).join(' ');
    const headerLine = headers.length > 0 ? `Sheet: ${sheetName} | Headers: ${headers.join(', ')}` : `Sheet: ${sheetName}`;
    return { text: `${headerLine}\n${cellValues}`, sheetName };
  });
}

// ─── main ──────────────────────────────────────────────────────────
async function main() {
  console.log(`\nalgoRAG Ingestion Pipeline${isDryRun ? ' [DRY RUN]' : ''}`);
  console.log('='.repeat(50));

  const files = allFiles(DOCS_DIR).filter((f) =>
    ['.pdf', '.docx', '.pptx', '.xlsx', '.txt'].includes(path.extname(f).toLowerCase())
  );

  if (files.length === 0) {
    console.log('No files found in /docs. Add documents and re-run.');
    return;
  }

  console.log(`Found ${files.length} file(s) in /docs\n`);

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 2400,   // ~600 tokens (4 chars/token avg)
    chunkOverlap: 320, // ~80 tokens
  });

  const allChunks: ChunkRecord[] = [];
  const startTime = Date.now();

  for (const filePath of files) {
    const source = path.basename(filePath);
    const folder = relFolder(filePath);
    const ext = path.extname(filePath).toLowerCase();

    console.log(`Processing: ${source}`);

    try {
      if (ext === '.pptx') {
        const slides = await parsePptxSlides(filePath);
        slides.forEach((slideText, idx) => {
          const section = extractSection(slideText);
          const contentType = detectContentType(slideText);
          const chunkIndex = idx;
          const id = `${source}_chunk_${chunkIndex}`;
          const prefixed = prefixChunk(slideText, source, folder, section, contentType);

          allChunks.push({
            id,
            text: slideText,
            prefixed,
            metadata: {
              source,
              folder,
              doc_type: 'pptx',
              chunk_index: chunkIndex,
              section,
              content_type: contentType,
              slide_number: idx + 1,
              char_count: slideText.length,
            },
          });
        });
        console.log(`  → ${slides.length} slide(s)`);
      } else if (ext === '.xlsx') {
        const sheets = parseXlsx(filePath);
        sheets.forEach(({ text, sheetName }, idx) => {
          const section = extractSection(text);
          const contentType = detectContentType(text);
          const id = `${source}_chunk_${idx}`;
          const prefixed = prefixChunk(text, source, folder, section, contentType);

          allChunks.push({
            id,
            text,
            prefixed,
            metadata: {
              source,
              folder,
              doc_type: 'xlsx',
              chunk_index: idx,
              section,
              content_type: contentType,
              sheet_name: sheetName,
              char_count: text.length,
            },
          });
        });
        console.log(`  → ${sheets.length} sheet(s)`);
      } else {
        let rawText = '';
        if (ext === '.pdf') rawText = await parsePdf(filePath);
        else if (ext === '.docx') rawText = await parseDocx(filePath);
        else rawText = fs.readFileSync(filePath, 'utf-8');

        const docs = await splitter.createDocuments([rawText]);
        docs.forEach((doc, idx) => {
          const text = doc.pageContent;
          const section = extractSection(text);
          const contentType = detectContentType(text);
          const id = `${source}_chunk_${idx}`;
          const prefixed = prefixChunk(text, source, folder, section, contentType);

          allChunks.push({
            id,
            text,
            prefixed,
            metadata: {
              source,
              folder,
              doc_type: ext.slice(1),
              chunk_index: idx,
              section,
              content_type: contentType,
              char_count: text.length,
            },
          });
        });
        console.log(`  → ${docs.length} chunk(s)`);
      }
    } catch (err) {
      console.error(`  ERROR processing ${source}:`, err);
    }
  }

  console.log(`\nTotal chunks: ${allChunks.length}`);

  if (isDryRun) {
    console.log('\n[DRY RUN] No data written to ChromaDB.');
    allChunks.slice(0, 3).forEach((c, i) => {
      console.log(`\n--- Sample chunk ${i + 1} ---`);
      console.log('ID:', c.id);
      console.log('Section:', c.metadata.section);
      console.log('Content type:', c.metadata.content_type);
      console.log('Chars:', c.metadata.char_count);
      console.log('Prefixed preview:', c.prefixed.slice(0, 150) + '…');
    });
    return;
  }

  // Embed in batches and upsert to ChromaDB
  const client = new ChromaClient({ path: CHROMA_URL });
  const collection = await client.getOrCreateCollection({
    name: COLLECTION_NAME,
    metadata: { 'hnsw:space': 'cosine' },
  });

  console.log(`\nEmbedding ${allChunks.length} chunks in batches of ${BATCH_SIZE}…`);

  for (let i = 0; i < allChunks.length; i += BATCH_SIZE) {
    const batch = allChunks.slice(i, i + BATCH_SIZE);
    const batchNum = Math.floor(i / BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(allChunks.length / BATCH_SIZE);

    process.stdout.write(`  Batch ${batchNum}/${totalBatches}…`);

    const embeddings = await embedBatch(batch.map((c) => c.prefixed));

    await collection.upsert({
      ids: batch.map((c) => c.id),
      documents: batch.map((c) => c.text),
      embeddings,
      metadatas: batch.map((c) => c.metadata),
    });

    process.stdout.write(' done\n');

    if (i + BATCH_SIZE < allChunks.length) {
      await delay(BATCH_DELAY_MS);
    }
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n✓ Ingestion complete`);
  console.log(`  Files processed : ${files.length}`);
  console.log(`  Chunks created  : ${allChunks.length}`);
  console.log(`  Time taken      : ${elapsed}s`);
  console.log(`  Collection      : ${COLLECTION_NAME}\n`);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
