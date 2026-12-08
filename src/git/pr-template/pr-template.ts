import {
  buildPullRequestBody,
  type PullRequestBody,
  pullRequestBodyFieldsSchema,
  renderPullRequestBody,
} from '@good-ground-collective/agentic-communication-standards/bodies'
import { z } from 'zod'
import { semanticTypes } from '../semantic-types.js'

/**
 * The validated shape of a pull request the CLI will open. Title parts mirror
 * the conventional-commit vocabulary; the body fields (`whatWasChanged`,
 * `whyWasItChanged`, `otsMaterials`, `ticketId`, `ticketUrl`) and their length
 * budget are the standards package's `pullRequestBodyFieldsSchema`, which
 * renders to the four human-facing sections (What / Why / OTS Materials /
 * Ticket Link) defined in docs/pr-body-format.md; branch/reviewer/label fields
 * are PR API parameters, not body content.
 *
 * The prose fields are authored upstream by the tech-writer agent — this
 * schema guarantees the skeleton and the length budget, not the wording.
 */
export const PullRequestTemplateSchema = z.object({
  type: z.enum(semanticTypes),
  scope: z.string().min(1),
  description: z.string().min(1),
  ...pullRequestBodyFieldsSchema.shape,
  closes: z
    .array(z.string().regex(/^(?:[\w.-]+\/[\w.-]+)?#\d+$/, 'expected #<number> or <owner>/<repo>#<number>'))
    .optional()
    .describe('Issues the pull request closes on merge, each rendered after a `Closes` keyword.'),
  baseBranch: z.string().min(1),
  headBranch: z.string().min(1),
  reviewers: z.array(z.string()).default([]),
  labels: z.array(z.string()).default([]),
})

export type PullRequestTemplate = z.infer<typeof PullRequestTemplateSchema>

export interface RenderedPullRequest {
  title: string
  body: string
}

export interface PullRequestBuilder {
  build(input: PullRequestTemplate): RenderedPullRequest
}

/**
 * Renders a validated template into a deterministic PR title and markdown body.
 * Same input always yields byte-identical output. The body is the standards
 * package's pull request body, built from the template's body fields and
 * rendered to markdown: "What Was Changed" and "Why Was It Changed" are always
 * present (their fields are required); "OTS Materials" and "Ticket Link"
 * appear only when their fields are supplied. The ticket link is a markdown
 * link when a URL is present, the bare id when only an id is, and the bare URL
 * when only a URL is. Each closed issue gets its own `Closes` line under
 * "Ticket Link", so the host closes it when the pull request merges.
 */
export class DefaultPullRequestBuilder implements PullRequestBuilder {
  build(input: PullRequestTemplate): RenderedPullRequest {
    const parsed = PullRequestTemplateSchema.parse(input)

    const title = `${parsed.type}(${parsed.scope}): ${parsed.description}`
    const built = buildPullRequestBody({
      whatWasChanged: parsed.whatWasChanged,
      whyWasItChanged: parsed.whyWasItChanged,
      ...(parsed.otsMaterials === undefined ? {} : { otsMaterials: parsed.otsMaterials }),
      ...(parsed.ticketId === undefined ? {} : { ticketId: parsed.ticketId }),
      ...(parsed.ticketUrl === undefined ? {} : { ticketUrl: parsed.ticketUrl }),
    })
    const body = renderPullRequestBody(this.withCloses(built, parsed.closes ?? []))

    return { title, body }
  }

  /**
   * The standards body has no field for closing keywords, so each `Closes` line
   * is written into the Ticket Link block, which gains its heading when the
   * template has no ticket. The renderer keeps block text it does not model.
   */
  private withCloses(body: PullRequestBody, closes: string[]): PullRequestBody {
    if (closes.length === 0) return body

    const lines = closes.map((issue) => `Closes ${issue}`).join('\n')
    const blocks = body.blocks.map((block) => ({ ...block }))
    const ticketLink = blocks.find((block) => block.kind === 'ticketLink')
    const last = blocks.at(-1)

    if (ticketLink !== undefined) {
      ticketLink.markdown = `${ticketLink.markdown}\n\n${lines}`
    } else {
      if (last !== undefined) last.markdown = `${last.markdown}\n\n`
      blocks.push({ kind: 'ticketLink', heading: 'Ticket Link', markdown: `## Ticket Link\n\n${lines}` })
    }

    return { ...body, blocks }
  }
}

export const pullRequestBuilder: PullRequestBuilder = new DefaultPullRequestBuilder()
