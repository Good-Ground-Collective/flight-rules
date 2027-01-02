import { describe, expect, it } from 'vitest'
import { StandardsBodyValidationGuard } from '../body-validation.js'
import { bugReportBody, layeredBody } from './valid-bodies.js'

describe('StandardsBodyValidationGuard', () => {
  const guard = new StandardsBodyValidationGuard()

  it('accepts a body that follows the layered body format', () => {
    expect(guard.validate(layeredBody('Something is off'), 'layered-body')).toEqual({
      format: 'layered-body',
      ok: true,
      problems: [],
    })
  })

  it('accepts a body that follows the bug report format', () => {
    expect(guard.validate(bugReportBody('It crashes'), 'bug-report')).toEqual({
      format: 'bug-report',
      ok: true,
      problems: [],
    })
  })

  it('names each section a layered body lacks', () => {
    const result = guard.validate('## Problem Statement\n\nOnly this.\n', 'layered-body')
    expect(result.ok).toBe(false)
    expect(result.problems.map((problem) => problem.section)).toEqual(['solution', 'acceptanceCriteria'])
  })

  it('names each section a bug report lacks', () => {
    const result = guard.validate('## Symptom\n\nIt crashes.\n', 'bug-report')
    expect(result.problems.map((problem) => problem.section)).toEqual([
      'stepsToReproduce',
      'expectedVsActual',
      'fixedWhen',
    ])
  })

  it('reports a body with no recognised sections, or an empty one, without throwing', () => {
    for (const body of ['Just prose, no headings.', '']) {
      const result = guard.validate(body, 'layered-body')
      expect(result.ok).toBe(false)
      expect(result.problems.length).toBeGreaterThan(0)
    }
  })

  it('reads a CRLF body the way it reads an LF body', () => {
    expect(guard.validate(layeredBody('Windows line endings').replaceAll('\n', '\r\n'), 'layered-body').ok).toBe(true)
  })

  it('throws naming every failing section and the doc command', () => {
    expect(() => guard.assertValid('## Problem Statement\n\nOnly this.\n', { format: 'layered-body' })).toThrow(
      /does not follow the layered-body format[\s\S]*solution[\s\S]*acceptanceCriteria[\s\S]*flight-rules doc layered-body-format/,
    )
    expect(() => guard.assertValid('prose', { format: 'bug-report' })).toThrow(/flight-rules doc bug-report-format/)
  })

  it('does not mention the skip flag in the error', () => {
    expect(() => guard.assertValid('prose', { format: 'layered-body' })).not.toThrow(/skip/i)
  })

  it.each([
    ['layered-body', layeredBody('Something is off')],
    ['bug-report', bugReportBody('It crashes')],
  ] as const)('accepts a %s body that starts by naming who asked', (format, body) => {
    expect(guard.validate(`**Requested by:** Ada Lovelace\n\n${body}`, format).problems).toEqual([])
  })

  it('passes anything through when validation is skipped', () => {
    expect(() => guard.assertValid('prose', { format: 'layered-body', skipBodyValidation: true })).not.toThrow()
  })
})
