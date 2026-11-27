/**
 * Backend-only Pinecone REST client for Competitive Mode RAG.
 * Avoids a hard dependency on @pinecone-database/pinecone when npm install is flaky.
 * Requires PINECONE_API_KEY + (PINECONE_HOST or PINECONE_INDEX).
 */

export function pineconeConfigured(): boolean {
  // Serverless indexes require an explicit host for data-plane calls.
  return Boolean(process.env.PINECONE_API_KEY && process.env.PINECONE_HOST)
}

export function getPineconeIndexName() {
  return process.env.PINECONE_INDEX || 'aira-pyq-dev'
}

function pineconeBaseUrl(): string | null {
  if (process.env.PINECONE_HOST) {
    return process.env.PINECONE_HOST.replace(/\/$/, '')
  }
  // Serverless indexes need PINECONE_HOST; without it we cannot call.
  return null
}

export async function pineconeUpsert(records: {
  id: string
  values: number[]
  metadata?: Record<string, string | number | boolean>
}[]) {
  const host = pineconeBaseUrl()
  const key = process.env.PINECONE_API_KEY
  if (!host || !key) {
    return { ok: false as const, reason: 'missing_host_or_key' as const }
  }
  const res = await fetch(`${host}/vectors/upsert`, {
    method: 'POST',
    headers: {
      'Api-Key': key,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ vectors: records }),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    return { ok: false as const, reason: 'upsert_failed' as const, status: res.status, text }
  }
  return { ok: true as const }
}

export async function pineconeQuery(input: {
  vector: number[]
  topK: number
  filter?: Record<string, unknown>
}) {
  const host = pineconeBaseUrl()
  const key = process.env.PINECONE_API_KEY
  if (!host || !key) {
    return { ok: false as const, matches: [] as { id: string; score?: number; metadata?: Record<string, unknown> }[] }
  }
  const res = await fetch(`${host}/query`, {
    method: 'POST',
    headers: {
      'Api-Key': key,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      vector: input.vector,
      topK: input.topK,
      includeMetadata: true,
      filter: input.filter,
    }),
  })
  if (!res.ok) {
    return { ok: false as const, matches: [] }
  }
  const json = (await res.json()) as {
    matches?: { id: string; score?: number; metadata?: Record<string, unknown> }[]
  }
  return { ok: true as const, matches: json.matches || [] }
}

/** Compatibility shim used by older call sites. */
export async function getPineconeIndex() {
  if (!pineconeConfigured() || !pineconeBaseUrl()) return null
  return {
    upsert: async ({ records }: { records: Parameters<typeof pineconeUpsert>[0] }) =>
      pineconeUpsert(records),
    query: async (q: { vector: number[]; topK: number; includeMetadata?: boolean; filter?: Record<string, unknown> }) =>
      pineconeQuery(q),
  }
}
