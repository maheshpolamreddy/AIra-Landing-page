import { NextResponse } from 'next/server'
import { loadPyqBank, loadSession } from '@/lib/pyq/bank'
import { assertSessionOwner } from '@/lib/pyq/owner'
import { querySolutions } from '@/lib/pyq/rag'

export const runtime = 'nodejs'

/**
 * Post-submit AI Explanation for a PYQ attempt question.
 * Requires session status SUBMITTED. Keys never returned on ACTIVE sessions.
 * Ownership is derived from the verified Bearer token — body.ownerUid is ignored.
 */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await ctx.params
    const body = (await req.json()) as { questionId?: string; ownerUid?: string }
    const questionId = String(body.questionId || '')
    if (!questionId) {
      return NextResponse.json({ error: 'questionId required', code: 'INVALID' }, { status: 400 })
    }

    let session = loadSession(sessionId)
    if (!session) {
      const { getExamSessionFromFirestore } = await import('@/lib/pyq/firestore')
      const { persistSessionLocal } = await import('@/lib/pyq/bank')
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
    if (session.status !== 'SUBMITTED') {
      return NextResponse.json(
        { error: 'Explanation available only after submission', code: 'NOT_SUBMITTED' },
        { status: 403 },
      )
    }
    if (!session.questionIds.includes(questionId)) {
      return NextResponse.json(
        { error: 'Question not in this attempt', code: 'NOT_IN_ATTEMPT' },
        { status: 400 },
      )
    }

    const bankQ =
      loadPyqBank(session.exam).find((q) => q.id === questionId) ||
      loadPyqBank().find((q) => q.id === questionId)
    const serverEntry = session._serverAnswers[questionId]
    const verifiedAnswer =
      serverEntry && typeof serverEntry === 'object' && 'answer' in serverEntry
        ? serverEntry.answer
        : serverEntry

    const studentQ = session.studentQuestions.find((q) => q.id === questionId)
    const subject = String((studentQ as { subject?: string })?.subject || bankQ?.subject || 'PHYSICS')
    const stem = String((studentQ as { content?: { text?: string } })?.content?.text || bankQ?.content?.text || '')

    const reviewedSolution = bankQ?.aiSolution || null
    const rag = await querySolutions({
      exam: String(session.exam),
      subject,
      questionId,
      text: `${stem}\n${reviewedSolution || ''}`,
      topK: 4,
    })

    const rawCitations = rag.hits
      .filter((h) => h.text)
      .map((h) => ({
        id: h.id,
        sourceId: h.sourceId,
        page: h.page,
        score: h.score,
        excerpt: h.text.slice(0, 280),
        questionId: (h as { questionId?: string }).questionId || undefined,
      }))

    // Concept notes are supporting only — prefer same-question / high-score hits.
    // Otherwise fall back to verified-key-only (do not invent reasoning from unrelated notes).
    const citations = rawCitations.filter((c) => {
      const same =
        c.id.includes(questionId) ||
        (c.questionId && c.questionId === questionId) ||
        c.id === `concept-${questionId}` ||
        c.id === `sol-${questionId}`
      return same || (typeof c.score === 'number' && c.score >= 0.85)
    })

    // Prefer exact reviewed solution; Pinecone hits are supporting context
    if (reviewedSolution) {
      return NextResponse.json({
        ok: true,
        questionId,
        verifiedAnswer,
        explanation: reviewedSolution,
        source: 'REVIEWED_SOLUTION',
        citations,
        pineconeConfigured: rag.configured,
      })
    }

    if (!citations.length) {
      return NextResponse.json({
        ok: true,
        questionId,
        verifiedAnswer,
        explanation: null,
        message: 'Verified answer available; a sourced step-by-step explanation is unavailable.',
        source: 'VERIFIED_ANSWER_ONLY',
        citations: [],
        pineconeConfigured: rag.configured,
      })
    }

    const context = citations.map((c, i) => `[${i + 1}] ${c.excerpt}`).join('\n')
    const prompt = `Explain this competitive-exam question step by step using only the verified answer and cited sources. Concept notes are supporting material only. If sources do not clearly support this exact question, say a sourced explanation is unavailable and state the verified answer only.\n\nQuestion:\n${stem}\n\nVerified answer:\n${JSON.stringify(verifiedAnswer)}\n\nSources:\n${context}`

    let generated: string | null = null
    try {
      const groqKey = process.env.GROQ_API_KEY
      if (groqKey) {
        const model = process.env.GROQ_CHAT_MODEL || 'openai/gpt-oss-20b'
        const aiRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${groqKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            messages: [
              {
                role: 'system',
                content:
                  'You are an exam tutor. Use retrieved sources as reference only. Never invent facts that contradict the verified answer.',
              },
              { role: 'user', content: prompt },
            ],
          }),
        })
        if (aiRes.ok) {
          const json = (await aiRes.json()) as {
            choices?: { message?: { content?: string } }[]
          }
          generated = json.choices?.[0]?.message?.content || null
        }
      }
    } catch {
      generated = null
    }

    if (!generated) {
      const exactNote = citations.find(
        (c) =>
          c.questionId === questionId ||
          c.id === `concept-${questionId}` ||
          c.id.includes(questionId),
      )
      if (exactNote?.excerpt) {
        return NextResponse.json({
          ok: true,
          questionId,
          verifiedAnswer,
          explanation: exactNote.excerpt,
          source: 'CONCEPT_NOTE',
          citations,
          pineconeConfigured: rag.configured,
        })
      }
      return NextResponse.json({
        ok: true,
        questionId,
        verifiedAnswer,
        explanation: null,
        message: 'Verified answer available; a sourced step-by-step explanation is unavailable.',
        source: 'VERIFIED_ANSWER_ONLY',
        citations,
        pineconeConfigured: rag.configured,
      })
    }

    return NextResponse.json({
      ok: true,
      questionId,
      verifiedAnswer,
      explanation: generated,
      source: 'RAG_GENERATED',
      citations,
      pineconeConfigured: rag.configured,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Explain failed'
    return NextResponse.json({ error: message, code: 'PYQ_EXPLAIN_FAILED' }, { status: 500 })
  }
}
