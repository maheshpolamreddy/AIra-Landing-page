import { NextResponse } from 'next/server'
import {
  loadSession,
  persistSessionLocal,
  saveSessionResponses,
  toClientSession,
} from '@/lib/pyq/bank'
import { getExamSessionFromFirestore, saveExamSession } from '@/lib/pyq/firestore'
import { assertSessionOwner, resolveOwnerUidFromRequest } from '@/lib/pyq/owner'

export const runtime = 'nodejs'

export async function GET(
  req: Request,
  ctx: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await ctx.params

  let session = loadSession(sessionId)
  if (!session) {
    session = await getExamSessionFromFirestore(sessionId)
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
  return NextResponse.json(toClientSession(session))
}

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await ctx.params
    const body = (await req.json()) as {
      responses?: Record<string, unknown>
      ownerUid?: string | null
    }
    const tokenUid = await resolveOwnerUidFromRequest(req)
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
    // Ownership check uses verified token only — body.ownerUid cannot spoof access.
    const client = saveSessionResponses(sessionId, body.responses || {}, tokenUid)
    const full = loadSession(sessionId)
    if (full) await saveExamSession(full).catch(() => null)
    return NextResponse.json(client)
  } catch (err) {
    const code = (err as { code?: string }).code || 'PYQ_SAVE_FAILED'
    const message = err instanceof Error ? err.message : 'Save failed'
    const status = code === 'NOT_FOUND' ? 404 : code === 'FORBIDDEN' ? 403 : 500
    return NextResponse.json({ error: message, code }, { status })
  }
}
