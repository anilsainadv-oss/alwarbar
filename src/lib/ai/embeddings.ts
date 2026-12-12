import crypto from 'crypto';

export const EMBEDDING_DIMENSION = 1536;
export const GEMINI_DEFAULT_MODEL = 'gemini-embedding-001';
export const GEMINI_MAX_INPUT_TOKENS = 2048;
export const GEMINI_SAFE_TOKEN_BUDGET = 1800;

export type EmbeddingProviderName = 'gemini' | 'openai' | 'deterministic_local';
export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

export interface EmbeddingOptions {
  taskType?: EmbeddingTaskType;
}

export interface EmbeddingProviderInfo {
  provider: EmbeddingProviderName;
  model: string;
  dimensions: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * L2-normalizes a vector so its Euclidean norm equals 1.0.
 * Required for truncated Matryoshka vectors (e.g. gemini-embedding-001 at 1536 dims).
 */
export function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm === 0) {
    throw new Error('Cannot L2-normalize a zero or non-finite embedding vector');
  }
  const normalized = new Array<number>(vec.length);
  for (let i = 0; i < vec.length; i++) {
    normalized[i] = Number((vec[i] / norm).toFixed(8));
  }
  return normalized;
}

/**
 * Estimates token count conservatively and trims text so it stays strictly under
 * Gemini's 2048-token input limit.
 */
export function truncateToEmbeddingTokenBudget(text: string, maxTokens = GEMINI_SAFE_TOKEN_BUDGET): string {
  const clean = (text || '').trim();
  if (!clean) return '';

  // Conservative bound: ~3.5 chars/token and ~1.4 tokens/word for dense legal citations
  const maxChars = Math.floor(maxTokens * 3.5);
  let trimmed = clean.length > maxChars ? clean.slice(0, maxChars) : clean;

  const words = trimmed.split(/\s+/);
  const maxWords = Math.floor(maxTokens / 1.4);
  if (words.length > maxWords) {
    trimmed = words.slice(0, maxWords).join(' ');
  }

  return trimmed.trim();
}

/**
 * Generates a unit-normalized deterministic 1536-dimensional vector
 * from text using multi-hash token projection.
 * Used ONLY for local/offline tests (never in production).
 */
export function generateDeterministicEmbedding(text: string, dimensions = EMBEDDING_DIMENSION): number[] {
  const clean = (text || '').toLowerCase().trim();
  const vector = new Float64Array(dimensions);

  if (!clean) {
    vector[0] = 1.0;
    return Array.from(vector);
  }

  const tokens = clean.split(/[\s,.;:()\[\]{}"'\-]+/).filter(t => t.length > 1);
  const ngrams: string[] = [];
  for (let i = 0; i < clean.length - 3; i++) {
    ngrams.push(clean.substring(i, i + 3));
  }

  const allTokens = [...tokens, ...ngrams];

  for (const tok of allTokens) {
    const hash = crypto.createHash('sha256').update(tok).digest();
    for (let i = 0; i < 8; i++) {
      const idx = hash.readUInt16LE(i * 2) % dimensions;
      const weight = hash.readInt8(16 + i) / 128.0;
      vector[idx] += weight;
    }
  }

  let sumSq = 0;
  for (let i = 0; i < dimensions; i++) {
    sumSq += vector[i] * vector[i];
  }

  const norm = Math.sqrt(sumSq) || 1.0;
  const normalized = new Array<number>(dimensions);
  for (let i = 0; i < dimensions; i++) {
    normalized[i] = Number((vector[i] / norm).toFixed(6));
  }

  return normalized;
}

/**
 * Computes Cosine Similarity between two numeric vectors.
 * Returns value between -1.0 and 1.0 (typically 0.0 to 1.0 for normalized text vectors).
 */
export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dotProduct / denom;
}

export class EmbeddingService {
  private get configuredProvider(): string {
    return (process.env.EMBEDDING_PROVIDER || '').toLowerCase().trim();
  }

  private get geminiApiKey(): string {
    return (process.env.GEMINI_API_KEY || '').trim();
  }

  private get geminiModel(): string {
    return (process.env.EMBEDDING_MODEL || GEMINI_DEFAULT_MODEL).trim();
  }

  private get openAiApiKey(): string {
    return (process.env.OPENAI_API_KEY || '').trim();
  }

  private get openAiModel(): string {
    return (process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small').trim();
  }

  private get isProduction(): boolean {
    return process.env.NODE_ENV === 'production';
  }

  private resolveProvider(): EmbeddingProviderName {
    const requested = this.configuredProvider;
    const hasGemini = Boolean(this.geminiApiKey);
    const hasOpenAi = Boolean(this.openAiApiKey && this.openAiApiKey.startsWith('sk-'));

    if (requested === 'gemini') {
      if (hasGemini) return 'gemini';
      if (this.isProduction) {
        throw new Error('EMBEDDING_PROVIDER=gemini but GEMINI_API_KEY is missing in production (deterministic fallback disabled)');
      }
      return 'deterministic_local';
    }

    if (requested === 'openai') {
      if (hasOpenAi) return 'openai';
      if (this.isProduction) {
        throw new Error('EMBEDDING_PROVIDER=openai but OPENAI_API_KEY is missing in production (deterministic fallback disabled)');
      }
      return 'deterministic_local';
    }

    if (hasGemini) return 'gemini';
    if (hasOpenAi) return 'openai';

    if (this.isProduction) {
      throw new Error('No external embedding API key configured in production (NODE_ENV=production): deterministic-sha-1536 fallback is disabled');
    }

    return 'deterministic_local';
  }

  get isExternalConfigured(): boolean {
    const requested = this.configuredProvider;
    if (requested === 'gemini') return Boolean(this.geminiApiKey);
    if (requested === 'openai') return Boolean(this.openAiApiKey && this.openAiApiKey.startsWith('sk-'));
    return Boolean(this.geminiApiKey || (this.openAiApiKey && this.openAiApiKey.startsWith('sk-')));
  }

  getActiveModelInfo(): EmbeddingProviderInfo {
    const hasGemini = Boolean(this.geminiApiKey);
    const hasOpenAi = Boolean(this.openAiApiKey && this.openAiApiKey.startsWith('sk-'));
    const requested = this.configuredProvider;

    if ((requested === 'gemini' || (!requested && hasGemini)) && hasGemini) {
      return { provider: 'gemini', model: this.geminiModel, dimensions: EMBEDDING_DIMENSION };
    }
    if ((requested === 'openai' || (!requested && !hasGemini && hasOpenAi)) && hasOpenAi) {
      return { provider: 'openai', model: this.openAiModel, dimensions: EMBEDDING_DIMENSION };
    }
    return { provider: 'deterministic_local', model: 'deterministic-sha-1536', dimensions: EMBEDDING_DIMENSION };
  }

  private assertValidDimensions(vec: unknown): number[] {
    if (!Array.isArray(vec) || vec.length !== EMBEDDING_DIMENSION) {
      throw new Error(
        `Incompatible embedding dimension: expected ${EMBEDDING_DIMENSION}, got ${Array.isArray(vec) ? vec.length : typeof vec}`
      );
    }
    return vec as number[];
  }

  private async callGeminiEmbedContent(text: string, taskType: EmbeddingTaskType): Promise<number[]> {
    const model = this.geminiModel;
    const apiKey = this.geminiApiKey;
    const safeText = truncateToEmbeddingTokenBudget(text, GEMINI_SAFE_TOKEN_BUDGET);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:embedContent?key=${encodeURIComponent(apiKey)}`;

    const maxRetries = 4;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: `models/${model}`,
          content: { parts: [{ text: safeText }] },
          taskType,
          outputDimensionality: EMBEDDING_DIMENSION
        })
      });

      if (res.ok) {
        const data = await res.json();
        const rawVec = this.assertValidDimensions(data?.embedding?.values);
        return l2Normalize(rawVec);
      }

      const errBody = await res.text().catch(() => '');
      const isRetryable = res.status === 429 || res.status === 503;
      if (isRetryable && attempt < maxRetries) {
        const retryAfterSec = Number(res.headers.get('retry-after'));
        const baseDelay = Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? retryAfterSec * 1000
          : 1500 * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * 400);
        const delayMs = baseDelay + jitter;
        console.warn(`[EmbeddingService] Gemini HTTP ${res.status} (attempt ${attempt + 1}/${maxRetries + 1}), retrying in ${delayMs}ms...`);
        await sleep(delayMs);
        continue;
      }

      console.error(`[EmbeddingService] Gemini embedding failed (HTTP ${res.status}, model=${model}): ${errBody.slice(0, 200)}`);
      throw new Error(`Gemini embedding failed (HTTP ${res.status}): silent fallback is disabled`);
    }

    throw new Error('Gemini embedding failed after maximum retries');
  }

  private async callOpenAiEmbeddings(inputs: string[]): Promise<number[][]> {
    const model = this.openAiModel;
    const apiKey = this.openAiApiKey;
    const res = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        input: inputs.map(t => t.slice(0, 8000))
      })
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error(`[EmbeddingService] OpenAI embedding failed (HTTP ${res.status}, model=${model}): ${errBody.slice(0, 200)}`);
      throw new Error(`OpenAI embedding failed (HTTP ${res.status}): silent fallback is disabled`);
    }

    const data = await res.json();
    if (!Array.isArray(data?.data) || data.data.length !== inputs.length) {
      throw new Error(`OpenAI embedding count mismatch: expected ${inputs.length}, got ${data?.data?.length ?? 0}`);
    }
    return data.data.map((item: any) => l2Normalize(this.assertValidDimensions(item?.embedding)));
  }

  async generateEmbedding(text: string, options: EmbeddingOptions = {}): Promise<number[]> {
    const taskType: EmbeddingTaskType = options.taskType || 'RETRIEVAL_QUERY';
    const provider = this.resolveProvider();

    if (provider === 'gemini') {
      return this.callGeminiEmbedContent(text, taskType);
    }

    if (provider === 'openai') {
      const [vec] = await this.callOpenAiEmbeddings([text]);
      return vec;
    }

    return this.assertValidDimensions(generateDeterministicEmbedding(text, EMBEDDING_DIMENSION));
  }

  async generateBatchEmbeddings(texts: string[], options: EmbeddingOptions = {}): Promise<number[][]> {
    if (texts.length === 0) return [];

    const taskType: EmbeddingTaskType = options.taskType || 'RETRIEVAL_DOCUMENT';
    const provider = this.resolveProvider();

    if (provider === 'gemini') {
      const interRequestGapMs = Number(process.env.EMBEDDING_REQUEST_GAP_MS || 250);
      const results: number[][] = [];
      for (let i = 0; i < texts.length; i++) {
        if (i > 0 && interRequestGapMs > 0) {
          await sleep(interRequestGapMs);
        }
        results.push(await this.callGeminiEmbedContent(texts[i], taskType));
      }
      return results;
    }

    if (provider === 'openai') {
      return this.callOpenAiEmbeddings(texts);
    }

    return texts.map(t => this.assertValidDimensions(generateDeterministicEmbedding(t, EMBEDDING_DIMENSION)));
  }
}

export const embeddingService = new EmbeddingService();
