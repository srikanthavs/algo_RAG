import { NextRequest, NextResponse } from 'next/server';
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

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    question: string;
    answer: string;
    rating: 'up' | 'down';
    correction?: string;
    sources_used: string[];
  };

  const entry: FeedbackEntry = {
    question: body.question,
    answer: body.answer,
    rating: body.rating,
    correction: body.correction,
    sources_used: body.sources_used,
    timestamp: new Date().toISOString(),
  };

  const line = JSON.stringify(entry) + '\n';

  try {
    fs.appendFileSync(getFeedbackPath(), line, 'utf-8');
  } catch (err) {
    console.error('Failed to write feedback:', err);
    return NextResponse.json({ success: false, message: 'Failed to record feedback' }, { status: 500 });
  }

  return NextResponse.json({ success: true, message: 'Feedback recorded' });
}
