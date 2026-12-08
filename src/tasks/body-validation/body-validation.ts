import {
  parseBugReport,
  parseLayeredBody,
  validateBugReport,
  validateLayeredBody,
} from '@good-ground-collective/agentic-communication-standards/bodies'
import type { BodyFormat } from '../body-sections/body-sections.js'
import { inlineCodeDetailsMask, type InlineCodeDetailsMask } from '../body-sections/inline-code-details-mask.js'

export interface BodyProblem {
  section: string
  message: string
}

export interface BodyValidation {
  format: BodyFormat
  ok: boolean
  problems: BodyProblem[]
}

export interface BodyValidationGuard {
  validate(body: string, format: BodyFormat): BodyValidation
  assertValid(body: string, opts: { format: BodyFormat; skipBodyValidation?: boolean | undefined }): void
}

/**
 * Judges a tracker body against its format through the standards package's
 * parsers and validators, so the rules are the published schemas and never a
 * copy of them. `validate` never throws: a body that predates the formats comes
 * back `ok: false` with the sections it lacks. `assertValid` is the write-side
 * gate, which rejects naming each failing section, next to the portable-context
 * guard (docs/layered-body-format.md, "Validation").
 */
export class StandardsBodyValidationGuard implements BodyValidationGuard {
  private readonly detailsMask: InlineCodeDetailsMask = inlineCodeDetailsMask

  validate(body: string, format: BodyFormat): BodyValidation {
    const { body: masked } = this.detailsMask.mask(body.replaceAll('\r\n', '\n'))
    const { ok, problems } =
      format === 'bug-report' ? validateBugReport(parseBugReport(masked)) : validateLayeredBody(parseLayeredBody(masked))
    return { format, ok, problems: problems.map(({ section, message }) => ({ section, message })) }
  }

  assertValid(body: string, opts: { format: BodyFormat; skipBodyValidation?: boolean | undefined }): void {
    if (opts.skipBodyValidation === true) return
    const result = this.validate(body, opts.format)
    if (result.ok) return
    const listed = result.problems.map((problem) => `  ${problem.section}: ${problem.message}`).join('\n')
    throw new Error(
      `body does not follow the ${result.format} format:\n${listed}\n` +
        'Fix each section listed above, then retry. The format is documented in ' +
        `docs/${result.format === 'bug-report' ? 'bug-report-format.md' : 'layered-body-format.md'}.`,
    )
  }
}

export const bodyValidationGuard: BodyValidationGuard = new StandardsBodyValidationGuard()
