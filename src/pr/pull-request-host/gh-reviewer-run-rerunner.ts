import { z } from 'zod'
import { RepositorySlugSchema } from '../../git/clone-locator/repository-slug.schema.js'
import type { ExecFileFn } from './exec-file.js'
import type { RerunReview, RerunReviewOptions } from './pull-request-host.js'
import { ReviewerRunAmbiguousError, ReviewerRunNotFoundError } from './pull-request-host-errors.js'
import { ReviewerCheckMatcher } from './reviewer-check-matcher.js'

const GhReviewerRunRerunnerPropsSchema = z.object({
  repo: RepositorySlugSchema,
  execFile: z.custom<ExecFileFn>((value): value is ExecFileFn => typeof value === 'function'),
})

export type GhReviewerRunRerunnerProps = z.input<typeof GhReviewerRunRerunnerPropsSchema>

const headChecksQuery = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      headRefOid
      commits(last: 1) {
        nodes {
          commit {
            statusCheckRollup {
              contexts(first: 100) {
                pageInfo { hasNextPage }
                nodes { type: __typename ... on CheckRun { name detailsUrl } }
              }
            }
          }
        }
      }
    }
  }
}`

const GhHeadChecksSchema = z.object({
  data: z.object({
    repository: z.object({
      pullRequest: z.object({
        headRefOid: z.string(),
        commits: z.object({
          nodes: z.array(
            z.object({
              commit: z.object({
                statusCheckRollup: z
                  .object({
                    contexts: z.object({
                      pageInfo: z.object({ hasNextPage: z.boolean() }),
                      nodes: z.array(
                        z.union([
                          z.object({ type: z.literal('CheckRun'), name: z.string(), detailsUrl: z.string().nullable() }),
                          z.object({ type: z.string() }),
                        ]),
                      ),
                    }),
                  })
                  .nullable(),
              }),
            }),
          ),
        }),
      }),
    }),
  }),
})

const GhRunAttemptSchema = z.object({ attempt: z.number().int().positive() })

const actionsRunUrl = /\/actions\/runs\/(\d+)(?:[/?#]|$)/

/**
 * Re-runs the Actions run behind the reviewer's check on a pull request head and reports the attempt it started. Several
 * runs that carry the same reviewer check names re-run the newest; runs with different sets of names are ambiguous.
 */
export class GhReviewerRunRerunner {
  private readonly repo: string
  private readonly execFile: ExecFileFn
  private readonly reviewerChecks = new ReviewerCheckMatcher()

  constructor(props: GhReviewerRunRerunnerProps) {
    const parsed = GhReviewerRunRerunnerPropsSchema.parse(props)
    this.repo = parsed.repo
    this.execFile = parsed.execFile
  }

  async rerun(number: number, options: RerunReviewOptions): Promise<RerunReview> {
    const [owner = '', name = ''] = this.repo.split('/')
    const { stdout } = await this.execFile('gh', ['api', 'graphql', '-f', `query=${headChecksQuery}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `number=${number}`])
    const { headRefOid: headSha, commits } = GhHeadChecksSchema.parse(JSON.parse(stdout)).data.repository.pullRequest
    const contexts = commits.nodes[0]?.commit.statusCheckRollup?.contexts
    const truncated = contexts?.pageInfo.hasNextPage === true ? '; the head has more checks than were read' : ''
    const reviewerChecks = (contexts?.nodes ?? []).flatMap((node) =>
      'name' in node && this.reviewerChecks.matchesReviewerRun(node.name, options.reviewer) ? [{ name: node.name, detailsUrl: node.detailsUrl }] : [],
    )
    if (reviewerChecks.length === 0) {
      throw new ReviewerRunNotFoundError({ number, headSha, reason: `no reviewer check is on the head commit${truncated}` })
    }

    const runs = new Map<number, { checkName: string; names: Set<string> }>()
    for (const check of reviewerChecks) {
      const runId = actionsRunUrl.exec(check.detailsUrl ?? '')?.[1]
      if (runId === undefined) continue
      const entry = runs.get(Number(runId)) ?? { checkName: check.name, names: new Set<string>() }
      entry.names.add(check.name)
      runs.set(Number(runId), entry)
    }
    const ordered = [...runs].sort(([a], [b]) => b - a)
    const [first, ...others] = ordered
    if (first === undefined) {
      const listed = reviewerChecks.map((check) => check.name).join(', ')
      throw new ReviewerRunNotFoundError({ number, headSha, reason: `the reviewer check (${listed}) has no GitHub Actions run${truncated}` })
    }
    const key = (names: Set<string>): string => [...names].sort().join('\n')
    if (others.some(([, other]) => key(other.names) !== key(first[1].names))) {
      throw new ReviewerRunAmbiguousError({ number, headSha, runIds: [...runs.keys()] })
    }

    const [runId, { checkName }] = first
    const viewed = await this.execFile('gh', ['run', 'view', String(runId), '--repo', this.repo, '--json', 'attempt'])
    const previous = GhRunAttemptSchema.parse(JSON.parse(viewed.stdout)).attempt
    await this.execFile('gh', ['run', 'rerun', String(runId), '--repo', this.repo])
    return { number, headSha, runId, checkName, attempt: previous + 1 }
  }
}
