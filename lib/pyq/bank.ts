import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  buildPcmSectionOrder,
  pickSectionQuestions,
  type SectionSpec,
} from '@/lib/pyq/sectionPick'

export type PyqExamCode = 'JEE_ADVANCED' | 'JEE_MAIN' | string

export type BankQuestion = {
  id: string
  exam?: PyqExamCode
  year: number
  paper: number
  subject: string
  questionNumber: number
  questionType: string
  passageGroupId?: string | null
  content: {
    text: string
    latex: string[]
    images: string[]
    imageAssets?: {
      id: string
      type: string
      url: string
      altText?: string
      sourcePage?: number | null
    }[]
    tables: unknown[]
  }
  options: { label: string; text: string }[]
  answer: { kind: string; values?: string[]; value?: string } | null
  answerStatus: string
  answerSource?: string
  answerProvenance?: Record<string, unknown> | null
  aiSolution?: string | null
  aiModel?: string | null
  scoringEligible?: boolean
  visualStatus?: string
  source: Record<string, unknown>
  paperSource?: string
  /** Display QA against source PDF — key alone is not enough for student attempts. */
  displayReviewed?: boolean
  readyToServe?: boolean
  keyVerified?: boolean
  displayQa?: Record<string, unknown>
}

type BankFile = {
  questions: BankQuestion[]
}

/** Local session cache. On Vercel the app FS is read-only — use /tmp. */
function sessionDir(): string {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'pyq-sessions')
  }
  return path.join(process.cwd(), 'data', 'pyq-sessions')
}

function bankPaths(exam?: PyqExamCode): string[] {
  const examSlug =
    !exam || exam === 'JEE_ADVANCED'
      ? 'jee-advanced'
      : exam === 'JEE_MAIN'
        ? 'jee-main'
        : String(exam).toLowerCase().replace(/_/g, '-')
  const home = process.env.USERPROFILE || ''
  const tutorBase = path.join(home, 'Projects', 'AIra---AI-tutor', 'data', 'pyq')
  const paths = [
    path.join(process.cwd(), 'data', `pyq-bank-eligible-${examSlug}.json`),
    path.join(tutorBase, examSlug, 'reports', 'bank-eligible.json'),
  ]
  // Default / legacy Advanced bank
  if (!exam || exam === 'JEE_ADVANCED') {
    paths.unshift(path.join(process.cwd(), 'data', 'pyq-bank-eligible.json'))
    paths.push(path.join(tutorBase, 'jee-advanced', 'reports', 'bank-eligible.json'))
  }
  return paths
}

export function normalizeExamCode(exam?: string | null): PyqExamCode {
  const raw = String(exam || 'JEE_ADVANCED').trim()
  const id = raw.toLowerCase().replace(/_/g, '-')
  if (id === 'jee-main' || id === 'jee main') return 'JEE_MAIN'
  if (id === 'jee-advanced' || id === 'jee advanced') return 'JEE_ADVANCED'
  if (raw === 'JEE_MAIN' || raw === 'JEE_ADVANCED') return raw
  return raw.toUpperCase().replace(/-/g, '_')
}

export function loadPyqBank(exam?: PyqExamCode): BankQuestion[] {
  const wanted = exam ? normalizeExamCode(exam) : null
  for (const p of bankPaths(wanted || undefined)) {
    if (!existsSync(p)) continue
    const raw = JSON.parse(readFileSync(p, 'utf8')) as BankFile
    const questions = Array.isArray(raw.questions) ? raw.questions : []
    return questions
      .map((q) => ({
        ...q,
        exam: normalizeExamCode(q.exam || wanted || 'JEE_ADVANCED'),
      }))
      .filter((q) => !wanted || normalizeExamCode(q.exam) === wanted)
  }
  return []
}

export function stripAnswers(q: BankQuestion) {
  const {
    answer: _a,
    answerStatus: _s,
    answerSource: _src,
    answerProvenance: _p,
    aiSolution: _ai,
    aiModel: _m,
    scoringEligible: _e,
    ...rest
  } = q as BankQuestion & {
    answerStatus?: string
    answerSource?: string
    answerProvenance?: unknown
    aiSolution?: unknown
    aiModel?: unknown
    scoringEligible?: unknown
  }
  return rest
}

function isKeyVerified(q: BankQuestion): boolean {
  return (
    q.answerStatus === 'VERIFIED_FROM_SOURCE' ||
    q.answerStatus === 'EXTERNAL_VERIFIED' ||
    q.answerStatus === 'VERIFIED_BY_ADMIN'
  )
}

const BLOCKING_DISPLAY_ISSUES = new Set([
  'OPTION_CROP_UNREADABLE',
  'OPTION_MARKERS_NOT_FOUND',
  'OPTION_CROP_INCORRECT',
  'STEM_FIGURE_UNREADABLE_FULL_PAGE',
  'STEM_TOO_SHORT',
  'STEM_ANSWER_LEAK',
  'REQUIRED_FIGURE_MISSING',
  'EMPTY_OPTIONS_NO_FIGURE',
])

function hasBlockingDisplayIssue(q: BankQuestion): boolean {
  const issues = ((q as BankQuestion & { displayQa?: { issues?: string[] } }).displayQa
    ?.issues || []) as string[]
  return issues.some((i) => BLOCKING_DISPLAY_ISSUES.has(i))
}

/** Scored Mixed / practice eligibility — AI_DERIVED never auto-eligible.
 * Display QA must pass (readyToServe); a verified key alone is not enough.
 * Unreadable/incorrect required images never enter the Mixed pool.
 */
export function isBankEligible(q: BankQuestion): boolean {
  if (q.scoringEligible === false) return false
  if (q.questionType === 'UNKNOWN') return false
  if (q.paperSource === 'REVIEW_REQUIRED') return false
  if (hasBlockingDisplayIssue(q)) return false
  const ready =
    (q as BankQuestion & { readyToServe?: boolean }).readyToServe === true ||
    (q as BankQuestion & { displayReviewed?: boolean }).displayReviewed === true
  // Legacy fixture / advanced banks without displayQa fields keep prior behavior
  const hasDisplayGate =
    (q as BankQuestion & { readyToServe?: boolean }).readyToServe != null ||
    (q as BankQuestion & { displayReviewed?: boolean }).displayReviewed != null ||
    (q as BankQuestion & { displayQa?: unknown }).displayQa != null
  if (hasDisplayGate && !ready) return false
  if (q.answerStatus === 'VERIFIED_FROM_SOURCE') return true
  if (q.answerStatus === 'EXTERNAL_VERIFIED') return true
  if (q.answerStatus === 'VERIFIED_BY_ADMIN' && ready) return true
  return false
}

/**
 * Original Paper archive eligibility — full session fidelity.
 * Includes figure-held items so year·shift·date counts match the archived paper;
 * Mixed practice still uses isBankEligible (readyToServe).
 */
export function isOriginalArchiveEligible(q: BankQuestion): boolean {
  if (q.questionType === 'UNKNOWN') return false
  if (q.paperSource === 'REVIEW_REQUIRED') return false
  if (!isKeyVerified(q)) return false
  const issues = ((q as BankQuestion & { displayQa?: { issues?: string[] } }).displayQa
    ?.issues || []) as string[]
  // Broken stems stay out of student Original attempts
  if (issues.some((i) => i === 'STEM_TOO_SHORT' || i === 'STEM_ANSWER_LEAK' || i === 'KEY_NOT_VERIFIED')) {
    return false
  }
  return true
}

function mulberry32(a: number) {
  return function () {
    let t = (a += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function seedInt(seed: string) {
  return createHash('sha256').update(seed).digest().readUInt32BE(0)
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** True when the question has a student-safe cropped original diagram/figure. */
export function hasCleanDiagram(q: BankQuestion): boolean {
  const assets = q.content?.imageAssets || []
  if (
    assets.some(
      (a) =>
        a?.type === 'CROPPED_FIGURE' ||
        (typeof a?.url === 'string' && /crop-q/i.test(a.url)),
    )
  ) {
    return true
  }
  return (q.content?.images || []).some((u) => /crop-q/i.test(String(u)))
}

/**
 * Pick a Mixed PYQ set from real eligible bank questions.
 * Always mixes in diagrammatic questions when the pool has them.
 */
export function pickMixedQuestions(
  pool: BankQuestion[],
  input: {
    count: number
    physics?: number
    chemistry?: number
    mathematics?: number
  },
  rand: () => number,
): BankQuestion[] {
  if (pool.length < input.count) {
    throw Object.assign(
      new Error(`Insufficient questions: need ${input.count}, have ${pool.length}`),
      { code: 'INSUFFICIENT_POOL' },
    )
  }

  const bySub = {
    PHYSICS: pool.filter((q) => q.subject === 'PHYSICS'),
    CHEMISTRY: pool.filter((q) => q.subject === 'CHEMISTRY'),
    MATHEMATICS: pool.filter((q) => q.subject === 'MATHEMATICS'),
  }

  let selected: BankQuestion[]

  if (input.physics != null || input.chemistry != null || input.mathematics != null) {
    const sectionOrder = buildPcmSectionOrder({
      physics: input.physics,
      chemistry: input.chemistry,
      mathematics: input.mathematics,
    })
    const total = sectionOrder.reduce((s, x) => s + x.count, 0)
    if (total !== input.count) {
      throw Object.assign(new Error('Subject counts must equal count'), { code: 'INVALID_COUNTS' })
    }
    const picked = pickSectionQuestions(pool, sectionOrder, rand)
    selected = picked.selected as BankQuestion[]
  } else {
    const withFig = shuffle(
      pool.filter(hasCleanDiagram),
      rand,
    )
    const withoutFig = shuffle(
      pool.filter((q) => !hasCleanDiagram(q)),
      rand,
    )

    // Guarantee diagram mix every Mixed exam when any exist
    const diagramQuota =
      withFig.length === 0
        ? 0
        : input.count <= 2
          ? Math.min(1, withFig.length)
          : Math.min(withFig.length, Math.max(1, Math.round(input.count * 0.3)))

    selected = []
    const used = new Set<string>()

    for (const q of withFig) {
      if (selected.length >= diagramQuota) break
      selected.push(q)
      used.add(q.id)
    }

    // Year diversity for the remainder
    const restPool = shuffle(
      pool.filter((q) => !used.has(q.id)),
      rand,
    )
    const yearsInPool = [...new Set(restPool.map((q) => q.year))]
    if (yearsInPool.length >= 2 && selected.length < input.count) {
      const byYear = new Map<number, BankQuestion[]>()
      for (const q of restPool) {
        if (!byYear.has(q.year)) byYear.set(q.year, [])
        byYear.get(q.year)!.push(q)
      }
      for (const y of shuffle(yearsInPool, rand)) {
        if (selected.length >= input.count) break
        const list = byYear.get(y) || []
        const q = list.find((x) => !used.has(x.id))
        if (!q) continue
        selected.push(q)
        used.add(q.id)
      }
    }

    for (const q of [...withoutFig, ...withFig]) {
      if (selected.length >= input.count) break
      if (used.has(q.id)) continue
      selected.push(q)
      used.add(q.id)
    }

    selected = shuffle(selected, rand)
  }

  if (selected.length < input.count) {
    throw Object.assign(
      new Error(`Insufficient questions after mix: need ${input.count}, have ${selected.length}`),
      { code: 'INSUFFICIENT_POOL' },
    )
  }

  return selected.slice(0, input.count)
}

export type PyqSessionRecord = {
  examSessionId: string
  exam: PyqExamCode
  mode: 'MIXED_PYQ' | 'ORIGINAL_PAPER'
  status: 'ACTIVE' | 'SUBMITTED'
  ownerUid: string | null
  generatedAt: string
  updatedAt: string
  seed: string
  config: Record<string, unknown>
  sectionIds?: string[]
  sections?: {
    id: string
    subjectId: string
    subject: string
    label: string
    questionIds: string[]
    yearsUsed: number[]
    singleYearWarning?: boolean
  }[]
  questionIds: string[]
  yearsUsed?: number[]
  diagramQuestionCount?: number
  responses?: Record<string, unknown>
  studentQuestions: Array<Record<string, unknown> & { id: string; options: { label: string }[]; questionType: string }>
  _serverAnswers: Record<
    string,
    | { kind: string; values?: string[]; value?: string }
    | {
        answer: { kind: string; values?: string[]; value?: string } | null
        answerStatus?: string
        answerSource?: string
      }
    | null
  >
}

export function persistSessionLocal(session: PyqSessionRecord) {
  const dir = sessionDir()
  try {
    mkdirSync(dir, { recursive: true })
    writeFileSync(path.join(dir, `${session.examSessionId}.json`), JSON.stringify(session), 'utf8')
  } catch (err) {
    // Production must rely on Firestore when the local FS is unavailable.
    if ((err as NodeJS.ErrnoException)?.code === 'EROFS') return
    throw err
  }
}

export function toClientSession(session: PyqSessionRecord) {
  const { _serverAnswers: _, ...client } = session
  return client
}

export function buildMixedSession(input: {
  count: number
  years?: number[]
  physics?: number
  chemistry?: number
  mathematics?: number
  seed?: string
  exam?: string
  ownerUid?: string | null
  catalogOrder?: Array<{ id: string; name: string; questionsCount?: number }>
  sectionOrder?: SectionSpec[]
}) {
  const exam = normalizeExamCode(input.exam || 'JEE_ADVANCED')
  const seed = input.seed || randomBytes(8).toString('hex')
  const sessionId = `pyq-mixed-${seed}`
  // Idempotent Start: return existing ACTIVE session for same seed
  const existing = loadSession(sessionId)
  if (existing && existing.status !== 'SUBMITTED') {
    return toClientSession(existing as PyqSessionRecord)
  }

  const rand = mulberry32(seedInt(seed))
  let pool = loadPyqBank(exam).filter(isBankEligible)
  if (input.years?.length) {
    pool = pool.filter((q) => input.years!.includes(q.year))
  }

  const sectionOrder =
    input.sectionOrder ||
    (input.physics != null || input.chemistry != null || input.mathematics != null
      ? buildPcmSectionOrder({
          physics: input.physics,
          chemistry: input.chemistry,
          mathematics: input.mathematics,
          catalogOrder: input.catalogOrder,
        })
      : null)

  let selected: BankQuestion[]
  let sections: PyqSessionRecord['sections'] = undefined

  if (sectionOrder?.length) {
    const total = sectionOrder.reduce((s, x) => s + x.count, 0)
    if (total !== input.count) {
      throw Object.assign(new Error('Subject counts must equal count'), { code: 'INVALID_COUNTS' })
    }
    const picked = pickSectionQuestions(pool, sectionOrder, rand)
    const byId = new Map(pool.map((q) => [q.id, q]))
    selected = picked.questionIds.map((id) => byId.get(id)!).filter(Boolean)
    sections = picked.sections
  } else {
    selected = pickMixedQuestions(pool, input, rand)
  }

  const serverAnswers: PyqSessionRecord['_serverAnswers'] = {}
  for (const q of selected) {
    serverAnswers[q.id] = {
      answer: q.answer,
      answerStatus: q.answerStatus,
      answerSource: q.answerSource,
    }
  }

  const now = new Date().toISOString()
  const session: PyqSessionRecord = {
    examSessionId: sessionId,
    exam,
    mode: 'MIXED_PYQ',
    status: 'ACTIVE',
    ownerUid: input.ownerUid ?? null,
    generatedAt: now,
    updatedAt: now,
    seed,
    config: { ...input, exam },
    sectionIds: sections?.map((s) => s.id),
    sections,
    questionIds: selected.map((q) => q.id),
    yearsUsed: [...new Set(selected.map((q) => q.year))].sort((a, b) => a - b),
    diagramQuestionCount: selected.filter(hasCleanDiagram).length,
    responses: {},
    studentQuestions: selected.map((q, i) => ({
      sessionOrder: i,
      ...stripAnswers(q),
      sourceType: 'PYQ' as const,
      exam,
    })),
    _serverAnswers: serverAnswers,
  }

  persistSessionLocal(session)
  return toClientSession(session)
}

/** Normalize session labels for JEE Main (e.g. "22 Jan" ↔ "22jan"). */
export function normalizeSessionKey(raw: string | null | undefined): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}

/** Session date from bank row — prefers source.sessionDate, else id slug. */
export function sessionDateFromQuestion(q: BankQuestion): string {
  const fromSource = String((q.source as { sessionDate?: string } | undefined)?.sessionDate || '').trim()
  if (fromSource) return fromSource
  const m = String(q.id || '').match(/:s\d+-([^:]+):/i)
  if (!m) return ''
  // Expand "22jan" → "22 Jan" for display when only id is available
  const slug = m[1]
  const parts = slug.match(/^(\d+)([a-z]+)$/i)
  if (!parts) return slug
  return `${parts[1]} ${parts[2].slice(0, 1).toUpperCase()}${parts[2].slice(1).toLowerCase()}`
}

export type OriginalSessionMeta = {
  year: number
  paper: number
  sessionDate: string
  label: string
  /** Archive total (reference) — includes figure-held rows. */
  questionCount: number
  archiveCount: number
  /** Questions that can actually be launched (ready + no blocking image issues). */
  launchableCount: number
  /** True only when every archived question in the shift is launchable. */
  launchable: boolean
}

/** List one-session originals in the archive bank (full paper fidelity + launch gate). */
export function listOriginalSessions(opts?: {
  exam?: string
  year?: number
}): OriginalSessionMeta[] {
  const exam = normalizeExamCode(opts?.exam || 'JEE_ADVANCED')
  const bank = loadPyqBank(exam).filter((q) => isOriginalArchiveEligible(q))
  const byKey = new Map<
    string,
    OriginalSessionMeta & { _launchable: number }
  >()

  for (const q of bank) {
    if (opts?.year != null && q.year !== opts.year) continue
    const sessionDate =
      exam === 'JEE_MAIN' ? sessionDateFromQuestion(q) : ''
    // Advanced: paper alone defines the paper; Main: year+shift+sessionDate
    const key =
      exam === 'JEE_MAIN'
        ? `${q.year}|s${q.paper}|${normalizeSessionKey(sessionDate)}`
        : `${q.year}|p${q.paper}`
    const existing = byKey.get(key)
    const canLaunch = isBankEligible(q)
    if (existing) {
      existing.questionCount += 1
      existing.archiveCount += 1
      if (canLaunch) existing._launchable += 1
      existing.launchableCount = existing._launchable
      existing.launchable =
        existing.archiveCount > 0 && existing._launchable === existing.archiveCount
      continue
    }
    const label =
      exam === 'JEE_MAIN'
        ? `${q.year} · Shift ${q.paper} · ${sessionDate || 'session'}`
        : `${q.year} · Paper ${q.paper}`
    byKey.set(key, {
      year: q.year,
      paper: q.paper,
      sessionDate: sessionDate || '',
      label,
      questionCount: 1,
      archiveCount: 1,
      launchableCount: canLaunch ? 1 : 0,
      launchable: canLaunch,
      _launchable: canLaunch ? 1 : 0,
    })
  }

  return [...byKey.values()]
    .map(({ _launchable: _, ...rest }) => rest)
    .sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year
      if (a.paper !== b.paper) return a.paper - b.paper
      return String(a.sessionDate).localeCompare(String(b.sessionDate))
    })
}

export function buildOriginalSession(
  year: number,
  paper: number,
  opts?: { exam?: string; ownerUid?: string | null; sessionDate?: string | null },
) {
  const exam = normalizeExamCode(opts?.exam || 'JEE_ADVANCED')
  const wantSession = normalizeSessionKey(opts?.sessionDate)

  if (exam === 'JEE_MAIN' && !wantSession) {
    const available = listOriginalSessions({ exam, year }).filter((s) => s.paper === paper)
    throw Object.assign(
      new Error(
        available.length
          ? `sessionDate required for JEE Main. Available: ${available.map((s) => s.sessionDate).join(', ')}`
          : `No verified JEE Main sessions for ${year} shift ${paper}`,
      ),
      { code: available.length ? 'SESSION_REQUIRED' : 'INSUFFICIENT_POOL', available },
    )
  }

  const archivePool = loadPyqBank(exam)
    .filter((q) => {
      if (q.year !== year || q.paper !== paper || !isOriginalArchiveEligible(q)) return false
      if (exam !== 'JEE_MAIN') return true
      return normalizeSessionKey(sessionDateFromQuestion(q)) === wantSession
    })
    .sort((a, b) => a.questionNumber - b.questionNumber)

  if (!archivePool.length) {
    throw Object.assign(
      new Error(
        exam === 'JEE_MAIN'
          ? `No verified PYQs for ${year} shift ${paper} · ${opts?.sessionDate}`
          : `No verified PYQs for ${year} paper ${paper}`,
      ),
      { code: 'INSUFFICIENT_POOL' },
    )
  }

  const launchablePool = archivePool.filter((q) => isBankEligible(q))
  // Only offer a complete Original Paper when every archived question is usable.
  // Preserve the selected shift's full question ID set (no partial papers).
  if (launchablePool.length !== archivePool.length) {
    throw Object.assign(
      new Error(
        exam === 'JEE_MAIN'
          ? `Original paper incomplete for ${year} shift ${paper} · ${opts?.sessionDate}: ${launchablePool.length}/${archivePool.length} launchable (held images)`
          : `Original paper incomplete for ${year} paper ${paper}: ${launchablePool.length}/${archivePool.length} launchable`,
      ),
      {
        code: 'INCOMPLETE_PAPER',
        archiveCount: archivePool.length,
        launchableCount: launchablePool.length,
        available: listOriginalSessions({ exam, year }).filter((s) => s.paper === paper),
      },
    )
  }

  const pool = archivePool

  const sessionSlug =
    exam === 'JEE_MAIN' ? wantSession || 'session' : `p${paper}`
  const seed =
    exam === 'JEE_MAIN'
      ? `${exam}-${year}-s${paper}-${sessionSlug}`
      : `${exam}-${year}-p${paper}`
  const sessionId = `pyq-original-${seed}`
  const existing = loadSession(sessionId)
  if (existing && existing.status !== 'SUBMITTED') {
    // Reject stale oversized Main sessions that ignored sessionDate
    if (
      exam === 'JEE_MAIN' &&
      Array.isArray(existing.questionIds) &&
      existing.questionIds.length !== pool.length
    ) {
      // fall through and rebuild
    } else {
      return toClientSession(existing as PyqSessionRecord)
    }
  }

  const serverAnswers: PyqSessionRecord['_serverAnswers'] = {}
  for (const q of pool) {
    serverAnswers[q.id] = {
      answer: q.answer,
      answerStatus: q.answerStatus,
      answerSource: q.answerSource,
    }
  }

  const now = new Date().toISOString()
  const sessionDate =
    exam === 'JEE_MAIN' ? sessionDateFromQuestion(pool[0]) || String(opts?.sessionDate || '') : ''
  const session: PyqSessionRecord = {
    examSessionId: sessionId,
    exam,
    mode: 'ORIGINAL_PAPER',
    status: 'ACTIVE',
    ownerUid: opts?.ownerUid ?? null,
    generatedAt: now,
    updatedAt: now,
    seed,
    config: { year, paper, exam, sessionDate: sessionDate || undefined },
    questionIds: pool.map((q) => q.id),
    yearsUsed: [year],
    responses: {},
    studentQuestions: pool.map((q, i) => ({
      sessionOrder: i,
      ...stripAnswers(q),
      sourceType: 'PYQ' as const,
      exam,
    })),
    _serverAnswers: serverAnswers,
  }

  persistSessionLocal(session)
  return toClientSession(session)
}

export function loadSession(sessionId: string): PyqSessionRecord | null {
  const p = path.join(sessionDir(), `${sessionId}.json`)
  if (!existsSync(p)) return null
  return JSON.parse(readFileSync(p, 'utf8')) as PyqSessionRecord
}

export function saveSessionResponses(
  sessionId: string,
  responses: Record<string, unknown>,
  ownerUid?: string | null,
) {
  const session = loadSession(sessionId)
  if (!session) {
    throw Object.assign(new Error('Session not found'), { code: 'NOT_FOUND' })
  }
  if (session.ownerUid) {
    if (!ownerUid || session.ownerUid !== ownerUid) {
      throw Object.assign(new Error('Forbidden'), { code: 'FORBIDDEN' })
    }
  }
  if (session.status === 'SUBMITTED') {
    throw Object.assign(new Error('Session already submitted'), { code: 'ALREADY_SUBMITTED' })
  }
  session.responses = { ...(session.responses || {}), ...responses }
  session.updatedAt = new Date().toISOString()
  persistSessionLocal(session)
  return toClientSession(session)
}

function unwrapServerAnswer(
  entry:
    | { kind: string; values?: string[]; value?: string }
    | {
        answer: { kind: string; values?: string[]; value?: string } | null
        answerStatus?: string
        answerSource?: string
      }
    | null
    | undefined,
) {
  if (!entry) return null
  if ('answer' in entry) return entry.answer
  if ('kind' in entry) return entry
  return null
}

export function scoreSession(
  sessionId: string,
  answers: Record<string, string | string[] | number | null | undefined>,
) {
  const session = loadSession(sessionId)
  if (!session) {
    throw Object.assign(new Error('Session not found'), { code: 'NOT_FOUND' })
  }

  let correct = 0
  let incorrect = 0
  let unanswered = 0
  const details: unknown[] = []

  for (const q of session.studentQuestions) {
    const key = unwrapServerAnswer(session._serverAnswers[q.id])
    const given = answers[q.id]
    if (given == null || given === '' || (Array.isArray(given) && given.length === 0)) {
      unanswered += 1
      details.push({ id: q.id, result: 'unanswered' })
      continue
    }

    let ok = false
    if (key?.kind === 'OPTIONS' && key.values) {
      const givenLabels = (Array.isArray(given) ? given : [String(given)]).map((x) =>
        String(x).toUpperCase(),
      )
      const expected = [...key.values].map((x) => x.toUpperCase()).sort()
      const got = [...givenLabels].sort()
      ok = expected.length === got.length && expected.every((v, i) => v === got[i])
    } else if (key?.kind === 'NUMERIC' && key.value != null) {
      ok = String(given).trim() === String(key.value).trim()
    }

    if (ok) correct += 1
    else incorrect += 1
    details.push({ id: q.id, result: ok ? 'correct' : 'incorrect' })
  }

  // Default JEE-style until year-specific schemes are loaded
  const score = correct * 4 - incorrect
  session.status = 'SUBMITTED'
  session.responses = answers as Record<string, unknown>
  session.updatedAt = new Date().toISOString()
  persistSessionLocal(session as PyqSessionRecord)
  return { score, correct, incorrect, unanswered, details }
}
