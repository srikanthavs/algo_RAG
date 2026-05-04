import { NextResponse } from 'next/server';
import * as fs from 'fs';
import * as path from 'path';
import type { FeedbackEntry } from '@/lib/types';

function getFeedbackPath(): string {
  const envPath = process.env.FEEDBACK_FILE;
  if (envPath) {
    return path.isAbsolute(envPath) ? envPath : path.join(process.cwd(), envPath);
  }
  return path.join(process.cwd(), 'feedback.jsonl');
}

export async function GET() {
  let total = 0;
  let up = 0;
  let down = 0;
  const recent_corrections: string[] = [];

  try {
    const content = fs.readFileSync(getFeedbackPath(), 'utf-8');
    const lines = content.split('\n').filter(Boolean);
    total = lines.length;

    const entries: FeedbackEntry[] = lines
      .map((line) => {
        try {
          return JSON.parse(line) as FeedbackEntry;
        } catch {
          return null;
        }
      })
      .filter((e): e is FeedbackEntry => e !== null);

    up = entries.filter((e) => e.rating === 'up').length;
    down = entries.filter((e) => e.rating === 'down').length;

    const corrections = entries
      .filter((e) => e.rating === 'down' && e.correction)
      .map((e) => e.correction as string);

    recent_corrections.push(...corrections.slice(-5));
  } catch {
    // File doesn't exist yet — return zeroes
  }

  return NextResponse.json({ total, up, down, recent_corrections });
}
