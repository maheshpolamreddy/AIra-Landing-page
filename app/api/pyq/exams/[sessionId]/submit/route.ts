import { NextResponse } from 'next/server'
import { loadSession, persistSessionLocal, scoreSession } from '@/lib/pyq/bank'
import { getExamSessionFromFirestore, saveExamSession } from '@/lib/pyq/firestore'
import { assertSessionOwner } from '@/lib/pyq/owner'

export const runtime = 'nodejs'

export async function POST(
  req: Request,
  ctx: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await ctx.params
    const body = (await req.json()) as { answers?: Record<string, unknown> }

    let session = loadSession(sessionId)
    if (!session) {
      session = await getExamSessionFromFirestore(sessionId)
      if (session) persistSessionLocal(session)
    }
    if (!session) {
      return NextResponse.json({ error: 'Session not found', code: 'NOT_FOUND' }, { status: 404 })
    }

    const ownerCheck = await assertSessionOwner(req, session.ownerUid)
    if (!ownerCheck.ok) {
      return NextResponse.json(
        { error: ownerCheck.error, code: ownerCheck.code },
        { status: ownerCheck.status },
      )
    }

    const result = scoreSession(sessionId, (body.answers || {}) as Record<string, string | string[]>)
    const updated = loadSession(sessionId)
    if (updated) await saveExamSession(updated).catch(() => null)
    return NextResponse.json(result)
  } catch (err) {
    const code = (err as { code?: string }).code || 'PYQ_SUBMIT_FAILED'
    const message = err instanceof Error ? err.message : 'Submit failed'
    const status = code === 'NOT_FOUND' ? 404 : code === 'FORBIDDEN' ? 403 : 500
    return NextResponse.json({ error: message, code }, { status })
  }
}
