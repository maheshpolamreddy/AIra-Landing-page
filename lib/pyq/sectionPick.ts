/**
 * Pure helpers for subject-section Mixed PYQ assembly.
 * Section order is preserved; shuffle is per-section only.
 */

export type SectionSubject = 'PHYSICS' | 'CHEMISTRY' | 'MATHEMATICS' | string

export type SectionSpec = {
  id: string
  subjectId: string
  subject: SectionSubject
  label: string
  count: number
}

export type PickableQuestion = {
  id: string
  year: number
  subject: string
  passageGroupId?: string | null
}

export type SectionPickResult = {
  sections: {
    id: string
    subjectId: string
    subject: string
    label: string
    questionIds: string[]
    yearsUsed: number[]
    singleYearWarning?: boolean
  }[]
  questionIds: string[]
  selected: PickableQuestion[]
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function normalizeSubject(s: string): string {
  const u = String(s || '').toUpperCase()
  if (u === 'MATH' || u === 'MATHS' || u === 'MATHEMATICS') return 'MATHEMATICS'
  if (u === 'PHY' || u === 'PHYSICS') return 'PHYSICS'
  if (u === 'CHEM' || u === 'CHEMISTRY') return 'CHEMISTRY'
  return u
}

/** Map catalog subject ids (phy/chem/math) → bank subject codes. */
export function catalogSubjectToBank(subjectId: string): SectionSubject {
  const id = String(subjectId || '').toLowerCase()
  if (id === 'phy' || id === 'physics') return 'PHYSICS'
  if (id === 'chem' || id === 'chemistry') return 'CHEMISTRY'
  if (id === 'math' || id === 'mathematics' || id === 'maths') return 'MATHEMATICS'
  return String(subjectId || '').toUpperCase()
}

/**
 * Round-robin across year buckets within one subject, without replacement.
 * Passage groups stay together and count fully toward the quota.
 */
export function pickFromSubjectPool<T extends PickableQuestion>(
  pool: T[],
  count: number,
  rand: () => number,
): T[] {
  if (count <= 0) return []
  if (pool.length < count) {
    throw Object.assign(
      new Error(`Insufficient questions: need ${count}, have ${pool.length}`),
      { code: 'INSUFFICIENT_POOL' },
    )
  }

  const byYear = new Map<number, T[]>()
  for (const q of shuffle(pool, rand)) {
    if (!byYear.has(q.year)) byYear.set(q.year, [])
    byYear.get(q.year)!.push(q)
  }
  const years = shuffle([...byYear.keys()], rand)
  const used = new Set<string>()
  const selected: T[] = []

  const takeGroup = (seed: T) => {
    const gid = seed.passageGroupId
    if (!gid) return [seed]
    return pool.filter((q) => q.passageGroupId === gid)
  }

  // Round-robin years until quota met or buckets empty
  let progress = true
  while (selected.length < count && progress) {
    progress = false
    for (const y of years) {
      if (selected.length >= count) break
      const bucket = byYear.get(y) || []
      while (bucket.length && selected.length < count) {
        const next = bucket.shift()!
        if (used.has(next.id)) continue
        const group = takeGroup(next)
        const room = count - selected.length
        if (group.length > room) {
          // Do not split groups; skip this group if it would overflow
          if (group.length > 1) continue
        }
        for (const g of group) {
          if (used.has(g.id)) continue
          if (selected.length >= count) break
          selected.push(g)
          used.add(g.id)
        }
        progress = true
        break
      }
    }
  }

  // Fill remainder from any leftover in pool order
  if (selected.length < count) {
    for (const q of shuffle(pool, rand)) {
      if (selected.length >= count) break
      if (used.has(q.id)) continue
      const group = takeGroup(q)
      if (group.length > count - selected.length && group.length > 1) continue
      for (const g of group) {
        if (used.has(g.id)) continue
        if (selected.length >= count) break
        selected.push(g)
        used.add(g.id)
      }
    }
  }

  if (selected.length < count) {
    throw Object.assign(
      new Error(`Insufficient after year mix: need ${count}, have ${selected.length}`),
      { code: 'INSUFFICIENT_POOL' },
    )
  }

  return selected.slice(0, count)
}

export function pickSectionQuestions<T extends PickableQuestion>(
  pool: T[],
  sectionOrder: SectionSpec[],
  rand: () => number,
): SectionPickResult {
  const used = new Set<string>()
  const sections: SectionPickResult['sections'] = []
  const selected: T[] = []

  for (const spec of sectionOrder) {
    const subject = normalizeSubject(spec.subject)
    const subjectPool = pool.filter(
      (q) => normalizeSubject(q.subject) === subject && !used.has(q.id),
    )
    if (subjectPool.length < spec.count) {
      throw Object.assign(
        new Error(
          `Insufficient ${subject}: need ${spec.count}, have ${subjectPool.length}`,
        ),
        { code: 'INSUFFICIENT_POOL', subject },
      )
    }
    const picked = pickFromSubjectPool(subjectPool, spec.count, rand)
    const shuffled = shuffle(picked, rand)
    for (const q of shuffled) used.add(q.id)
    selected.push(...shuffled)
    const yearsUsed = [...new Set(shuffled.map((q) => q.year))].sort((a, b) => a - b)
    sections.push({
      id: spec.id,
      subjectId: spec.subjectId,
      subject,
      label: spec.label,
      questionIds: shuffled.map((q) => q.id),
      yearsUsed,
      singleYearWarning: yearsUsed.length < 2,
    })
  }

  return {
    sections,
    questionIds: selected.map((q) => q.id),
    selected,
  }
}

/** Build Physics→Chemistry→Mathematics (or catalog order) section specs from quotas. */
export function buildPcmSectionOrder(input: {
  physics?: number
  chemistry?: number
  mathematics?: number
  /** Catalog order override: phy | chem | math */
  catalogOrder?: Array<{ id: string; name: string; questionsCount?: number }>
}): SectionSpec[] {
  if (input.catalogOrder?.length) {
    return input.catalogOrder.map((s) => {
      const bank = catalogSubjectToBank(s.id)
      const count =
        bank === 'PHYSICS'
          ? input.physics ?? s.questionsCount ?? 0
          : bank === 'CHEMISTRY'
            ? input.chemistry ?? s.questionsCount ?? 0
            : bank === 'MATHEMATICS'
              ? input.mathematics ?? s.questionsCount ?? 0
              : s.questionsCount ?? 0
      return {
        id: `sec-${s.id}`,
        subjectId: s.id,
        subject: bank,
        label: s.name,
        count,
      }
    }).filter((s) => s.count > 0)
  }

  const specs: SectionSpec[] = []
  if (input.physics != null && input.physics > 0) {
    specs.push({
      id: 'sec-phy',
      subjectId: 'phy',
      subject: 'PHYSICS',
      label: 'Physics',
      count: input.physics,
    })
  }
  if (input.chemistry != null && input.chemistry > 0) {
    specs.push({
      id: 'sec-chem',
      subjectId: 'chem',
      subject: 'CHEMISTRY',
      label: 'Chemistry',
      count: input.chemistry,
    })
  }
  if (input.mathematics != null && input.mathematics > 0) {
    specs.push({
      id: 'sec-math',
      subjectId: 'math',
      subject: 'MATHEMATICS',
      label: 'Mathematics',
      count: input.mathematics,
    })
  }
  return specs
}
