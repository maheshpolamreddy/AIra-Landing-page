import { NextResponse } from 'next/server'
import {
  buildOriginalSession,
  listOriginalSessions,
  loadSession,
  normalizeExamCode,
} from '@/lib/pyq/bank'
import { saveExamSession } from '@/lib/pyq/firestore'
import { resolveOwnerUidFromRequest } from '@/lib/pyq/owner'

export const runtime = 'nodejs'

/** List available original sessions (JEE Main = year+shift+sessionDate). */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url)
    const exam = normalizeExamCode(url.searchParams.get('exam') || 'JEE_MAIN')
    const yearRaw = url.searchParams.get('year')
    const year = yearRaw != null && yearRaw !== '' ? Number(yearRaw) : undefined
    const sessions = listOriginalSessions({
      exam,
      year: Number.isFinite(year) ? year : undefined,
    })
    const launchable = sessions.filter((s) => s.launchable)
    return NextResponse.json({
      exam,
      sessions,
      archiveSessionCount: sessions.length,
      launchableSessionCount: launchable.length,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'List sessions failed'
    return NextResponse.json({ error: message, code: 'LIST_FAILED' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      year?: number
      paper?: number
      sessionDate?: string
      exam?: string
      examId?: string
      ownerUid?: string | null
    }
    const year = Number(body.year)
    const paper = Number(body.paper)
    if (!Number.isFinite(year) || (paper !== 1 && paper !== 2)) {
      return NextResponse.json(
        { error: 'year and paper/shift (1|2) required', code: 'INVALID' },
        { status: 400 },
      )
    }
    const exam = normalizeExamCode(body.exam || body.examId || 'JEE_ADVANCED')
    // Owner from verified session token only — body.ownerUid cannot grant ownership.
    const ownerUid = await resolveOwnerUidFromRequest(req)
    if (exam === 'JEE_MAIN' && !String(body.sessionDate || '').trim()) {
      const available = listOriginalSessions({ exam, year }).filter((s) => s.paper === paper)
      return NextResponse.json(
        {
          error: 'sessionDate required for JEE Main original paper',
          code: 'SESSION_REQUIRED',
          available,
        },
        { status: 400 },
      )
    }
    const client = buildOriginalSession(year, paper, {
      exam,
      ownerUid,
      sessionDate: body.sessionDate ?? null,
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
    const code = (err as { code?: string }).code || 'PYQ_ORIGINAL_FAILED'
    const message = err instanceof Error ? err.message : 'Original exam failed'
    const available = (err as { available?: unknown }).available
    const archiveCount = (err as { archiveCount?: number }).archiveCount
    const launchableCount = (err as { launchableCount?: number }).launchableCount
    const status =
      code === 'INSUFFICIENT_POOL' || code === 'INCOMPLETE_PAPER'
        ? 422
        : code === 'SESSION_REQUIRED'
          ? 400
          : 500
    return NextResponse.json(
      {
        error: message,
        code,
        ...(available ? { available } : {}),
        ...(archiveCount != null ? { archiveCount } : {}),
        ...(launchableCount != null ? { launchableCount } : {}),
      },
      { status },
    )
  }
}
