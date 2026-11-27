/**
 * Embedding helpers for PYQ RAG.
 * Prefer OpenAI-compatible embeddings via Groq gateway when configured;
 * otherwise a deterministic local hash embedding (fixture/dev only).
 */
import { createHash } from 'node:crypto'

const DEFAULT_DIMS = Number(process.env.PINECONE_EMBEDDING_DIMS || 1536)

function localHashEmbedding(text: string, dims = DEFAULT_DIMS): number[] {
  const out = new Array<number>(dims).fill(0)
  const tokens = String(text || '')
    .toLowerCase()
    .split(/\W+/)
    .filter(Boolean)
  for (const tok of tokens) {
    const h = createHash('sha256').update(tok).digest()
    for (let i = 0; i < dims; i++) {
      out[i] += (h[i % h.length] / 255) * 2 - 1
    }
  }
  const norm = Math.sqrt(out.reduce((s, v) => s + v * v, 0)) || 1
  return out.map((v) => v / norm)
}

export type EmbedResult = {
  vectors: number[][]
  model: string
  dims: number
  provider: 'groq' | 'local-hash'
}

export async function embedTexts(texts: string[]): Promise<EmbedResult> {
  const dims = DEFAULT_DIMS
  const model = process.env.PINECONE_EMBEDDING_MODEL || 'text-embedding-3-small'
  const key = process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY || ''

  // Groq does not expose OpenAI embeddings reliably for all keys — fall back to local.
  // Keep the hook so production can swap to a real embedding endpoint later.
  if (key && process.env.PINECONE_EMBEDDING_ENDPOINT) {
    try {
      const res = await fetch(process.env.PINECONE_EMBEDDING_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ model, input: texts }),
      })
      if (res.ok) {
        const json = (await res.json()) as {
          data?: { embedding: number[] }[]
        }
        const vectors = (json.data || []).map((d) => d.embedding)
        if (vectors.length === texts.length) {
          return { vectors, model, dims: vectors[0]?.length || dims, provider: 'groq' }
        }
      }
    } catch {
      // fall through
    }
  }

  return {
    vectors: texts.map((t) => localHashEmbedding(t, dims)),
    model: `local-hash/${model}`,
    dims,
    provider: 'local-hash',
  }
}
