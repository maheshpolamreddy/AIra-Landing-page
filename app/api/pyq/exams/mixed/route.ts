import { NextResponse } from 'next/server'
import {
  buildMixedSession,
  isBankEligible,
  loadPyqBank,
  loadSession,
  normalizeExamCode,
} from '@/lib/pyq/bank'
import { saveExamSession } from '@/lib/pyq/firestore'
import { resolveOwnerUidFromRequest } from '@/lib/pyq/owner'

export const runtime = 'nodejs'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const exam = normalizeExamCode(url.searchParams.get('exam') || 'JEE_ADVANCED')
  const bank = loadPyqBank(exam)
  const eligible = bank.filter((q) => isBankEligible(q))
  const bySubject: Record<string, number> = {}
  const byYear: Record<number, number> = {}
  for (const q of eligible) {
    bySubject[q.subject] = (bySubject[q.subject] || 0) + 1
    byYear[q.year] = (byYear[q.year] || 0) + 1
  }
  return NextResponse.json({
    ok: true,
    exam,
    archiveCount: bank.length,
    eligibleCount: eligible.length,
    years: [...new Set(eligible.map((q) => q.year))].sort((a, b) => a - b),
    bySubject,
    byYear,
  })
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      count?: number
      years?: number[]
      physics?: number
      chemistry?: number
      mathematics?: number
      seed?: string
      exam?: string
      examId?: string
      ownerUid?: string | null
      catalogOrder?: Array<{ id: string; name: string; questionsCount?: number }>
    }
    const count = Number(body.count)
    if (!Number.isFinite(count) || count < 1 || count > 120) {
      return NextResponse.json({ error: 'count must be 1–120', code: 'INVALID_COUNTS' }, { status: 400 })
    }

    const exam = normalizeExamCode(body.exam || body.examId || 'JEE_ADVANCED')
    // Owner from verified session token only — body.ownerUid cannot grant ownership.
    const ownerUid = await resolveOwnerUidFromRequest(req)

    let physics = body.physics
    let chemistry = body.chemistry
    let mathematics = body.mathematics
    if (physics == null && chemistry == null && mathematics == null && body.catalogOrder?.length) {
      for (const s of body.catalogOrder) {
        const id = s.id.toLowerCase()
        const n = s.questionsCount ?? 0
        if (id === 'phy' || id === 'physics') physics = n
        if (id === 'chem' || id === 'chemistry') chemistry = n
        if (id === 'math' || id === 'mathematics') mathematics = n
      }
      const total = (physics || 0) + (chemistry || 0) + (mathematics || 0)
      if (total > 0 && total !== count) {
        const scale = count / total
        physics = Math.max(0, Math.round((physics || 0) * scale))
        chemistry = Math.max(0, Math.round((chemistry || 0) * scale))
        mathematics = Math.max(0, count - physics - chemistry)
      }
    }

    const client = buildMixedSession({
      count,
      years: body.years,
      physics,
      chemistry,
      mathematics,
      seed: body.seed,
      exam,
      ownerUid,
      catalogOrder: body.catalogOrder,
    })

    const full = loadSession(client.examSessionId)
    if (full) {
      const saved = await saveExamSession(full)
      if (!saved.ok && process.env.VERCEL) {
        return NextResponse.json(
          {
            error: `Session persist failed: ${saved.error || 'firestore_unavailable'}`,
            code: 'SESSION_PERSIST_FAILED',
          },
          { status: 500 },
        )
      }
    }

    return NextResponse.json(client)
  } catch (err) {
    const code = (err as { code?: string }).code || 'PYQ_MIXED_FAILED'
    const message = err instanceof Error ? err.message : 'Mixed exam failed'
    const status = code === 'INSUFFICIENT_POOL' || code === 'INVALID_COUNTS' ? 422 : 500
    return NextResponse.json({ error: message, code }, { status })
  }
}
