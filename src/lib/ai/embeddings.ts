import crypto from 'crypto';

export const EMBEDDING_DIMENSION = 1536;

/**
 * Generates a unit-normalized deterministic 1536-dimensional vector
 * from text using multi-hash token projection.
 * Used for offline execution, automated tests, and zero-cost baseline.
 */
export function generateDeterministicEmbedding(text: string, dimensions = EMBEDDING_DIMENSION): number[] {
  const clean = (text || '').toLowerCase().trim();
  const vector = new Float64Array(dimensions);
  
  if (!clean) {
    vector[0] = 1.0;
    return Array.from(vector);
  }

  // Tokenize by words and character n-grams (3-grams and 4-grams)
  const tokens = clean.split(/[\s,.;:()\[\]{}"'\-]+/).filter(t => t.length > 1);
  const ngrams: string[] = [];
  for (let i = 0; i < clean.length - 3; i++) {
    ngrams.push(clean.substring(i, i + 3));
  }

  const allTokens = [...tokens, ...ngrams];

  for (const tok of allTokens) {
    const hash = crypto.createHash('sha256').update(tok).digest();
    // Project across dimensions
    for (let i = 0; i < 8; i++) {
      const idx = hash.readUInt16LE(i * 2) % dimensions;
      const weight = (hash.readInt8(16 + i) / 128.0);
      vector[idx] += weight;
    }
  }

  // Calculate L2 norm for unit normalization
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
  private apiKey: string;
  private model: string;

  constructor() {
    this.apiKey = process.env.OPENAI_API_KEY || '';
    this.model = process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small';
  }

  get isExternalConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.startsWith('sk-'));
  }

  getActiveModelInfo(): { provider: 'openai' | 'deterministic_local'; model: string; dimensions: number } {
    return {
      provider: this.isExternalConfigured ? 'openai' : 'deterministic_local',
      model: this.isExternalConfigured ? this.model : 'deterministic-sha-1536',
      dimensions: EMBEDDING_DIMENSION
    };
  }

  private assertValidDimensions(vec: unknown): number[] {
    if (!Array.isArray(vec) || vec.length !== EMBEDDING_DIMENSION) {
      throw new Error(
        `Incompatible embedding dimension: expected ${EMBEDDING_DIMENSION}, got ${Array.isArray(vec) ? vec.length : typeof vec}`
      );
    }
    return vec as number[];
  }

  async generateEmbedding(text: string): Promise<number[]> {
    if (this.isExternalConfigured) {
      const res = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          model: this.model,
          input: text.slice(0, 8000)
        })
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.error(`[EmbeddingService] OpenAI embedding failed (HTTP ${res.status}, model=${this.model}): ${errBody.slice(0, 200)}`);
        throw new Error(`OpenAI embedding failed (HTTP ${res.status}): silent fallback is disabled`);
      }

      const data = await res.json();
      return this.assertValidDimensions(data?.data?.[0]?.embedding);
    }

    return this.assertValidDimensions(generateDeterministicEmbedding(text, EMBEDDING_DIMENSION));
  }

  async generateBatchEmbeddings(texts: string[]): Promise<number[][]> {
    if (this.isExternalConfigured && texts.length > 0) {
      const res = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: JSON.stringify({
          model: this.model,
          input: texts.map(t => t.slice(0, 8000))
        })
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        console.error(`[EmbeddingService] Batch OpenAI embedding failed (HTTP ${res.status}, model=${this.model}): ${errBody.slice(0, 200)}`);
        throw new Error(`Batch OpenAI embedding failed (HTTP ${res.status}): silent fallback is disabled`);
      }

      const data = await res.json();
      if (!Array.isArray(data?.data) || data.data.length !== texts.length) {
        throw new Error(`Batch OpenAI embedding count mismatch: expected ${texts.length}, got ${data?.data?.length ?? 0}`);
      }
      return data.data.map((item: any) => this.assertValidDimensions(item?.embedding));
    }

    return texts.map(t => this.assertValidDimensions(generateDeterministicEmbedding(t, EMBEDDING_DIMENSION)));
  }
}

export const embeddingService = new EmbeddingService();
