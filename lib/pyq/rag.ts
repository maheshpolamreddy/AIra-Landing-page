/**
 * PYQ solution / concept-note RAG over Pinecone.
 * Falls back to bundled concept-note JSON when Pinecone is unset or misses the question.
 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { embedTexts } from '@/lib/ai/embeddings'
import { getPineconeIndex, pineconeConfigured } from '@/lib/ai/pinecone'

export type RagChunk = {
  id: string
  text: string
  exam: string
  subject: string
  topic?: string
  questionId?: string
  sourceId?: string
  page?: number
  version?: string
}

export type RagHit = RagChunk & { score: number }

export async function upsertSolutionChunks(
  chunks: RagChunk[],
  opts?: { dryRun?: boolean },
): Promise<{ upserted: number; dryRun: boolean; configured: boolean }> {
  const configured = pineconeConfigured()
  if (opts?.dryRun || !configured) {
    return { upserted: chunks.length, dryRun: true, configured }
  }
  const index = await getPineconeIndex()
  if (!index) return { upserted: 0, dryRun: false, configured: false }

  const { vectors } = await embedTexts(chunks.map((c) => c.text))
  const records = chunks.map((c, i) => ({
    id: c.id,
    values: vectors[i],
    metadata: {
      exam: c.exam,
      subject: c.subject,
      topic: c.topic || '',
      questionId: c.questionId || '',
      sourceId: c.sourceId || '',
      page: c.page ?? -1,
      version: c.version || 'v1',
      text: c.text.slice(0, 3500),
    },
  }))

  const batchSize = 100
  for (let i = 0; i < records.length; i += batchSize) {
    await index.upsert({ records: records.slice(i, i + batchSize) })
  }
  return { upserted: records.length, dryRun: false, configured: true }
}

function loadLocalConceptHits(input: {
  exam: string
  subject: string
  questionId?: string
}): RagHit[] {
  const examSlug = String(input.exam || '')
    .toLowerCase()
    .replace(/_/g, '-')
  const candidates = [
    path.join(process.cwd(), 'data', `pyq-concept-notes-${examSlug}.json`),
    path.join(process.cwd(), 'data', 'pyq-concept-notes-jee-main.json'),
  ]
  for (const file of candidates) {
    if (!existsSync(file)) continue
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8')) as {
        notes?: Array<Record<string, unknown>>
      }
      const notes = Array.isArray(raw.notes) ? raw.notes : []
      const matched = notes.filter((n) => {
        const qid = String(n.questionId || '')
        if (input.questionId && qid === input.questionId) return true
        if (input.questionId && String(n.id || '').includes(input.questionId)) return true
        return false
      })
      if (!matched.length) continue
      return matched.map((n) => ({
        id: String(n.id || `concept-${n.questionId}`),
        text: String(n.text || ''),
        exam: String(n.exam || input.exam),
        subject: String(n.subject || input.subject),
        topic: n.topic ? String(n.topic) : undefined,
        questionId: n.questionId ? String(n.questionId) : undefined,
        sourceId: n.sourceId ? String(n.sourceId) : undefined,
        page: typeof n.page === 'number' ? n.page : undefined,
        score: 1,
      }))
    } catch {
      /* try next */
    }
  }
  return []
}

export async function querySolutions(input: {
  exam: string
  subject: string
  topic?: string
  questionId?: string
  text: string
  topK?: number
}): Promise<{ hits: RagHit[]; configured: boolean; fallback: boolean }> {
  const localHits = input.questionId ? loadLocalConceptHits(input) : []

  if (!pineconeConfigured()) {
    return { hits: localHits, configured: false, fallback: true }
  }
  const index = await getPineconeIndex()
  if (!index) return { hits: localHits, configured: false, fallback: true }

  const { vectors } = await embedTexts([input.text])
  const filter: Record<string, unknown> = {
    exam: { $eq: input.exam },
    subject: { $eq: input.subject },
  }
  if (input.topic) filter.topic = { $eq: input.topic }

  try {
    const res = await index.query({
      vector: vectors[0],
      topK: input.topK ?? 5,
      includeMetadata: true,
      filter,
    })
    const hits: RagHit[] = (res.matches || []).map((m) => {
      const md = (m.metadata || {}) as Record<string, unknown>
      return {
        id: String(m.id),
        text: String(md.text || ''),
        exam: String(md.exam || input.exam),
        subject: String(md.subject || input.subject),
        topic: md.topic ? String(md.topic) : undefined,
        questionId: md.questionId ? String(md.questionId) : undefined,
        sourceId: md.sourceId ? String(md.sourceId) : undefined,
        page: typeof md.page === 'number' ? md.page : undefined,
        score: m.score ?? 0,
      }
    })
    // Prefer exact local concept note when vector search misses the same question.
    const hasExact = hits.some(
      (h) =>
        h.questionId === input.questionId ||
        h.id === `concept-${input.questionId}` ||
        (input.questionId && h.id.includes(input.questionId)),
    )
    if (!hasExact && localHits.length) {
      return { hits: [...localHits, ...hits], configured: true, fallback: true }
    }
    return { hits, configured: true, fallback: !res.ok }
  } catch {
    return { hits: localHits, configured: true, fallback: true }
  }
}
