import OpenAI from 'openai';
import type { QueryType } from './types';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const VALID_TYPES: QueryType[] = ['process', 'issues', 'improvement', 'definition'];

export async function classifyQuery(question: string): Promise<QueryType> {
  const response = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    max_tokens: 10,
    messages: [
      {
        role: 'system',
        content:
          'Classify the user query into exactly one of these types and respond with only the type word: process | issues | improvement | definition',
      },
      { role: 'user', content: question },
    ],
  });

  const raw = (response.choices[0].message.content ?? '')
    .trim()
    .toLowerCase() as QueryType;

  return VALID_TYPES.includes(raw) ? raw : 'definition';
}
