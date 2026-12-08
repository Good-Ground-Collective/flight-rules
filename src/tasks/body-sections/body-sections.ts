import {
  bodyParser,
  parseBugReport,
  parseLayeredBody,
} from '@good-ground-collective/agentic-communication-standards/bodies'
import { inlineCodeDetailsMask, type InlineCodeDetailsMask } from './inline-code-details-mask.js'

/** Section keys backed by prose or a checklist; every one is an optional string on BodySections. */
const stringSectionKeys: SectionKey[] = [
  'problemStatement',
  'solution',
  'acceptanceCriteria',
  'technicalWriteup',
  'guidedWalkthrough',
  'symptom',
  'environment',
  'stepsToReproduce',
  'expectedVsActual',
  'rootCause',
  'fixedWhen',
  'evidence',
  'reproductionNotes',
]

export type BodyFormat = 'layered-body' | 'bug-report'

export type SectionKey =
  | 'problemStatement'
  | 'solution'
  | 'acceptanceCriteria'
  | 'technicalWriteup'
  | 'guidedWalkthrough'
  | 'symptom'
  | 'environment'
  | 'stepsToReproduce'
  | 'expectedVsActual'
  | 'rootCause'
  | 'fixedWhen'
  | 'evidence'
  | 'reproductionNotes'

export interface AcceptanceCriterion {
  text: string
  done: boolean
}

export interface SectionSourceInput {
  body: string
  format?: BodyFormat
}

export interface BodySections {
  format: BodyFormat
  problemStatement?: string
  solution?: string
  acceptanceCriteria?: string
  technicalWriteup?: string
  guidedWalkthrough?: string
  symptom?: string
  environment?: string
  stepsToReproduce?: string
  expectedVsActual?: string
  rootCause?: string
  fixedWhen?: string
  evidence?: string
  reproductionNotes?: string
  acceptanceCriteriaItems: AcceptanceCriterion[]
  fixedWhenItems: AcceptanceCriterion[]
}

export interface SectionReadResult {
  id: string
  section: string
  format: BodyFormat
  markdown: string | null
  items?: AcceptanceCriterion[]
}

export interface SectionSource {
  read(input: SectionSourceInput): BodySections
}

/**
 * Reads a body blob into its named prose sections and the two checklists it can
 * carry, through the standards package's body parsers. The format comes from
 * the caller-supplied `format` or, when absent, from the body's first level-2
 * heading outside fences and `<details>` blocks (`## Symptom` means a bug
 * report; anything else, a pull request body included, is read as a layered
 * body). The standards parsers keep the LLM-Context block that GitHub bodies
 * carry, and Jira bodies strip, in its own block, so it never bleeds into a
 * section. The Guided Walkthrough and Reproduction Notes blocks may be
 * hint-only or absent; that is a valid state, not an error. A field-backed
 * source that reads the same sections straight from tracker fields is the
 * planned sibling.
 */
export class BlobSectionSource implements SectionSource {
  private readonly detailsMask: InlineCodeDetailsMask = inlineCodeDetailsMask

  /** Both details blocks are read in either format, as this reader always has: a Bug-typed ticket written as a layered body keeps its Guided Walkthrough. */
  read(input: SectionSourceInput): BodySections {
    const { body, unmask } = this.detailsMask.mask(input.body.replaceAll('\r\n', '\n'))
    const format = input.format ?? this.sniff(body)
    const layered = parseLayeredBody(body)
    const bug = parseBugReport(body)

    return format === 'bug-report'
      ? this.withSections(
          { format, acceptanceCriteriaItems: [], fixedWhenItems: this.items(bug.fixedWhenItems, unmask) },
          { ...bug.sections, guidedWalkthrough: layered.sections.guidedWalkthrough },
          unmask,
        )
      : this.withSections(
          { format, acceptanceCriteriaItems: this.items(layered.acceptanceCriteriaItems, unmask), fixedWhenItems: [] },
          { ...layered.sections, reproductionNotes: bug.sections.reproductionNotes },
          unmask,
        )
  }

  /** A bug report leads with `## Symptom`; every other body, including one with no heading at all, is a layered body. */
  private sniff(body: string): BodyFormat {
    return bodyParser.formatOf(body) === 'bug-report' ? 'bug-report' : 'layered-body'
  }

  private items(items: AcceptanceCriterion[], unmask: (text: string) => string): AcceptanceCriterion[] {
    return items.map(({ text, done }) => ({ text: unmask(text), done }))
  }

  /** Copies the non-empty prose sections the parser found onto the result; a section the format does not carry stays absent. */
  private withSections(
    sections: BodySections,
    found: Partial<Record<SectionKey, string | undefined>>,
    unmask: (text: string) => string,
  ): BodySections {
    for (const key of stringSectionKeys) {
      const value = found[key]
      if (value !== undefined && value.length > 0) sections[key] = unmask(value)
    }

    return sections
  }
}

export const blobSectionSource: SectionSource = new BlobSectionSource()

export interface SectionSelector {
  select(id: string, sections: BodySections, slug: string): SectionReadResult
}

/** `--section <slug>` → the BodySections key it reads. Each slug is the heading in kebab-case. */
const sectionFields: Record<string, SectionKey> = {
  'problem-statement': 'problemStatement',
  solution: 'solution',
  'acceptance-criteria': 'acceptanceCriteria',
  'technical-writeup': 'technicalWriteup',
  'guided-walkthrough': 'guidedWalkthrough',
  symptom: 'symptom',
  environment: 'environment',
  'steps-to-reproduce': 'stepsToReproduce',
  'expected-vs-actual': 'expectedVsActual',
  'root-cause': 'rootCause',
  'fixed-when': 'fixedWhen',
  evidence: 'evidence',
  'reproduction-notes': 'reproductionNotes',
}

/**
 * Turns a read `BodySections` and a `--section` slug into the CLI's section
 * result. `markdown` is null when the detected format does not carry the
 * requested section; the checklist slugs also surface their parsed `items`.
 */
export class BodySectionSelector implements SectionSelector {
  select(id: string, sections: BodySections, slug: string): SectionReadResult {
    const field = sectionFields[slug]
    if (field === undefined) {
      throw new Error(`unknown section "${slug}" — expected one of: ${Object.keys(sectionFields).join(', ')}`)
    }

    return {
      id,
      section: slug,
      format: sections.format,
      markdown: sections[field] ?? null,
      ...(field === 'acceptanceCriteria' ? { items: sections.acceptanceCriteriaItems } : {}),
      ...(field === 'fixedWhen' ? { items: sections.fixedWhenItems } : {}),
    }
  }
}

export const sectionSelector: SectionSelector = new BodySectionSelector()
