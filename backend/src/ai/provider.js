import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

function normalizeVector(vec) {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) {
    norm += vec[i] * vec[i];
  }
  const mag = Math.sqrt(norm);
  if (mag === 0) return vec;
  return vec.map((v) => Number((v / mag).toFixed(6)));
}

function hashTokenToIndex(token, dimensions) {
  let hash = 2166136261;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % dimensions;
}

/**
 * Deterministic local embeddings & extractive answer generator for offline dev & automated tests.
 * Uses hashed word + character-trigram projections so cosine similarity captures lexical overlap.
 */
export function createMockAiProvider({ dimensions = 1536 } = {}) {
  function embedSingle(text) {
    const vec = new Array(dimensions).fill(0);
    const cleaned = String(text || '').toLowerCase().replace(/[^a-z0-9._-]+/g, ' ');
    const tokens = cleaned.split(/\s+/).filter(Boolean);

    for (const token of tokens) {
      vec[hashTokenToIndex(token, dimensions)] += 1;
      for (let i = 0; i <= token.length - 3; i++) {
        const trigram = token.slice(i, i + 3);
        vec[hashTokenToIndex(`tri:${trigram}`, dimensions)] += 0.5;
      }
    }
    return normalizeVector(vec);
  }

  return {
    name: 'mock',
    async embedText(text) {
      return embedSingle(text);
    },
    async embedBatch(texts) {
      return texts.map((t) => embedSingle(t));
    },
    async generateAnswer({ metadata = {} }) {
      const chunks = metadata.retrievedChunks || [];
      if (chunks.length === 0) {
        return {
          answer:
            'There is insufficient evidence in your authorized project logs and documentation to answer that question.',
          insufficientEvidence: true,
        };
      }

      const lines = chunks.slice(0, 4).map((c) => {
        const snippet = c.chunkText.replace(/\s+/g, ' ').trim().slice(0, 220);
        return `- [${c.sourceType}:${c.sourceId}] ${c.title}: ${snippet}`;
      });

      const summaryNote = metadata.question
        ? `Based on your project's authorized Relay logs and documentation for "${metadata.question}":`
        : 'Based on your project logs and documentation:';

      return {
        answer: `${summaryNote}\n\n${lines.join('\n')}`,
        insufficientEvidence: false,
      };
    },
  };
}

/**
 * OpenAI-compatible HTTP provider (supports OpenAI, OpenRouter, Groq, Ollama, Together, vLLM).
 */
export function createOpenAICompatibleProvider({
  apiKey,
  baseUrl = 'https://api.openai.com/v1',
  chatModel = 'gpt-4o-mini',
  embeddingModel = 'text-embedding-3-small',
  dimensions = 1536,
  fetchFn = fetch,
} = {}) {
  if (!apiKey) {
    throw new AppError('AI_API_KEY is required when AI_PROVIDER is openai or compatible', {
      statusCode: 503,
      code: 'AI_NOT_CONFIGURED',
    });
  }

  const normalizedBase = baseUrl.replace(/\/+$/, '');

  async function requestJson(endpoint, body) {
    const response = await fetchFn(`${normalizedBase}${endpoint}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new AppError(
        `AI provider request failed (${response.status}): ${errorText.slice(0, 200)}`,
        { statusCode: 502, code: 'AI_PROVIDER_ERROR' }
      );
    }

    return response.json();
  }

  return {
    name: 'openai-compatible',
    async embedText(text) {
      const [vector] = await this.embedBatch([text]);
      return vector;
    },

    async embedBatch(texts) {
      if (!texts || texts.length === 0) return [];
      const data = await requestJson('/embeddings', {
        model: embeddingModel,
        input: texts,
        dimensions,
      });
      const items = (data?.data || []).sort((a, b) => a.index - b.index);
      if (items.length !== texts.length) {
        throw new AppError('AI provider returned unexpected embedding count', {
          statusCode: 502,
          code: 'AI_PROVIDER_ERROR',
        });
      }
      return items.map((item) => item.embedding);
    },

    async generateAnswer({ systemPrompt, userPrompt }) {
      const data = await requestJson('/chat/completions', {
        model: chatModel,
        temperature: 0.1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      });

      const answer = data?.choices?.[0]?.message?.content?.trim();
      if (!answer) {
        throw new AppError('AI provider returned an empty response', {
          statusCode: 502,
          code: 'AI_PROVIDER_ERROR',
        });
      }

      const lower = answer.toLowerCase();
      const insufficientEvidence =
        lower.includes('insufficient evidence') ||
        lower.includes('do not have enough information') ||
        lower.includes('not present in the provided');

      return { answer, insufficientEvidence };
    },
  };
}

export function createAiProvider(config = env) {
  if (config.AI_PROVIDER === 'mock') {
    return createMockAiProvider({ dimensions: config.AI_EMBEDDING_DIMENSIONS });
  }

  return createOpenAICompatibleProvider({
    apiKey: config.AI_API_KEY,
    baseUrl: config.AI_BASE_URL,
    chatModel: config.AI_CHAT_MODEL,
    embeddingModel: config.AI_EMBEDDING_MODEL,
    dimensions: config.AI_EMBEDDING_DIMENSIONS,
  });
}
