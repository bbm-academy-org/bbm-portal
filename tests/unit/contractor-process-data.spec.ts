// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { parseContractorProcess } from '@/lib/contractor-process'
import { layoutProcess, type DiagramLayout } from '@/modules/contractor-process/layout'

/**
 * The committed process itself, `content/finance/contractor-process.json`
 * (#545). It is edited by hand through PRs, so this is the gate on those edits:
 * a mistake fails here with the parser's Russian errors, each naming its field.
 * Nothing about the CONTENT is pinned — an edit to the texts, the steps or the
 * lanes must not need a change to this file.
 */

const FILE = 'content/finance/contractor-process.json'

const parse = () =>
  parseContractorProcess(readFileSync(join(import.meta.dirname, '../..', FILE), 'utf8'))

const stepIds = (d: DiagramLayout | null) => d?.steps.map((s) => s.step.id)
const edgeEnds = (d: DiagramLayout | null) => d?.edges.map((e) => [e.edge.from, e.edge.to])

describe('the committed contractor process', () => {
  it('is valid', () => {
    const parsed = parse()
    expect(parsed.ok ? [] : parsed.errors, `ошибки в ${FILE}`).toEqual([])
  })

  it('is laid out whole: every step and edge, and the subprocess', () => {
    const parsed = parse()
    if (!parsed.ok) throw new Error(`ошибки в ${FILE} — см. тест «is valid»`)
    const { process } = parsed
    const { main, sub } = layoutProcess(process, (text) => text.length * 8)

    expect(stepIds(main)).toEqual(process.steps.map((s) => s.id))
    expect(edgeEnds(main)).toEqual(process.edges.map((e) => [e.from, e.to]))
    expect(stepIds(sub)).toEqual(process.subprocess?.steps.map((s) => s.id))
    expect(edgeEnds(sub)).toEqual(process.subprocess?.edges.map((e) => [e.from, e.to]))
    for (const edge of [...main.edges, ...(sub?.edges ?? [])]) {
      expect(edge.points.length).toBeGreaterThanOrEqual(2)
    }
  })
})
