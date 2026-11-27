import { verifyIdToken } from '@/lib/firebase/admin'

/**
 * Resolve the attempt owner from a verified Firebase ID token.
 * Never trusts client-supplied ownerUid in the JSON body.
 *
 * - Valid Bearer token → that uid
 * - Missing/invalid token → null (anonymous attempt)
 */
export async function resolveOwnerUidFromRequest(req: Request): Promise<string | null> {
  const header = req.headers.get('authorization') || req.headers.get('Authorization') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  if (!token) return null
  try {
    const decoded = await verifyIdToken(token)
    const uid = String(decoded.uid || '').trim()
    return uid || null
  } catch {
    return null
  }
}

/**
 * For owned sessions: caller must present a Bearer token whose uid matches session.ownerUid.
 * Body ownerUid is ignored (cannot grant access by spoofing another user's id).
 */
export async function assertSessionOwner(
  req: Request,
  sessionOwnerUid: string | null | undefined,
): Promise<{ ok: true; uid: string | null } | { ok: false; status: number; error: string; code: string }> {
  const tokenUid = await resolveOwnerUidFromRequest(req)
  if (!sessionOwnerUid) {
    return { ok: true, uid: tokenUid }
  }
  if (!tokenUid || tokenUid !== sessionOwnerUid) {
    return {
      ok: false,
      status: 403,
      error: 'Forbidden — requires the authenticated attempt owner',
      code: 'FORBIDDEN',
    }
  }
  return { ok: true, uid: tokenUid }
}
