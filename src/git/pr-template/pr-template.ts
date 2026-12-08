import {
  buildPullRequestBody,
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
 * when only a URL is.
 */
export class DefaultPullRequestBuilder implements PullRequestBuilder {
  build(input: PullRequestTemplate): RenderedPullRequest {
    const parsed = PullRequestTemplateSchema.parse(input)

    const title = `${parsed.type}(${parsed.scope}): ${parsed.description}`
    const body = renderPullRequestBody(
      buildPullRequestBody({
        whatWasChanged: parsed.whatWasChanged,
        whyWasItChanged: parsed.whyWasItChanged,
        ...(parsed.otsMaterials === undefined ? {} : { otsMaterials: parsed.otsMaterials }),
        ...(parsed.ticketId === undefined ? {} : { ticketId: parsed.ticketId }),
        ...(parsed.ticketUrl === undefined ? {} : { ticketUrl: parsed.ticketUrl }),
      }),
    )

    return { title, body }
  }
}

export const pullRequestBuilder: PullRequestBuilder = new DefaultPullRequestBuilder()
