import { z } from 'zod'
import { JsonReviewCodec, type ReviewCodec } from '../../code-review/review-codec.js'
import { PullRequestNotFoundError } from './pull-request-host-errors.js'
import { ReviewerUsageLimitParser } from './reviewer-usage-limit-parser.js'
import type { PullRequestCheck, PullRequestSignalsOptions, PullRequestStatus } from './pull-request-signals.schema.js'

type ExecFileFn = (file: string, args: readonly string[]) => Promise<{ stdout: string; stderr: string }>

const GhPullRequestSignalsReaderPropsSchema = z.object({
  repo: z.string().regex(/^[^/\s]+\/[^/\s]+$/, 'expected "owner/repo"'),
  execFile: z.custom<ExecFileFn>((value): value is ExecFileFn => typeof value === 'function'),
})

export type GhPullRequestSignalsReaderProps = z.input<typeof GhPullRequestSignalsReaderPropsSchema>

const pullRequestFragment = `fragment PullRequestSignals on PullRequest {
  number url title state isDraft headRefOid headRefName baseRefName mergeable mergeStateStatus
  labels(first: 100) { nodes { name } }
  commits(last: 1) {
    nodes {
      commit {
        statusCheckRollup {
          contexts(first: 100) {
            pageInfo { hasNextPage }
            nodes {
              type: __typename
              ... on CheckRun { name status conclusion }
              ... on StatusContext { context state }
            }
          }
        }
      }
    }
  }
  reviewThreads(first: 100) {
    pageInfo { hasNextPage endCursor }
    nodes { isResolved isOutdated }
  }
  reviews(last: 100) {
    pageInfo { hasPreviousPage startCursor }
    nodes { body createdAt updatedAt author { type: __typename login } }
  }
  comments(last: 100) {
    pageInfo { hasPreviousPage startCursor }
    nodes { body createdAt updatedAt author { type: __typename login } }
  }
}`

const earlierBodiesQueryTemplate = `query($owner: String!, $name: String!, $number: Int!, $startCursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      __CONNECTION__(last: 100, before: $startCursor) {
        pageInfo { hasPreviousPage startCursor }
        nodes { body createdAt updatedAt author { type: __typename login } }
      }
    }
  }
}`

const remainingThreadsQuery = `query($owner: String!, $name: String!, $number: Int!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $endCursor) {
        pageInfo { hasNextPage endCursor }
        nodes { isResolved isOutdated }
      }
    }
  }
}`

const AuthorSchema = z.object({ type: z.string(), login: z.string() }).nullable()
const AuthoredBodySchema = z.object({ body: z.string(), createdAt: z.string(), updatedAt: z.string().optional(), author: AuthorSchema })
const BodyPageSchema = z.object({
  pageInfo: z.object({ hasPreviousPage: z.boolean(), startCursor: z.string().nullable() }).default({ hasPreviousPage: false, startCursor: null }),
  nodes: z.array(AuthoredBodySchema),
})
const ThreadPageSchema = z.object({
  pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
  nodes: z.array(z.object({ isResolved: z.boolean(), isOutdated: z.boolean() })),
})

const CheckContextSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('CheckRun'), name: z.string(), status: z.string(), conclusion: z.string().nullable() }),
  z.object({ type: z.literal('StatusContext'), context: z.string(), state: z.string() }),
])

const GhPullRequestNodeSchema = z.object({
  number: z.number(),
  url: z.string(),
  title: z.string(),
  state: z.enum(['OPEN', 'MERGED', 'CLOSED']),
  isDraft: z.boolean(),
  headRefOid: z.string(),
  headRefName: z.string(),
  baseRefName: z.string(),
  mergeable: z.enum(['MERGEABLE', 'CONFLICTING', 'UNKNOWN']),
  mergeStateStatus: z.enum(['BEHIND', 'BLOCKED', 'CLEAN', 'DIRTY', 'DRAFT', 'HAS_HOOKS', 'UNKNOWN', 'UNSTABLE']),
  labels: z.object({ nodes: z.array(z.object({ name: z.string() })) }),
  commits: z.object({
    nodes: z.array(
      z.object({
        commit: z.object({
          statusCheckRollup: z
            .object({
              contexts: z.object({
                pageInfo: z.object({ hasNextPage: z.boolean() }),
                nodes: z.array(CheckContextSchema),
              }),
            })
            .nullable(),
        }),
      }),
    ),
  }),
  reviewThreads: ThreadPageSchema,
  reviews: BodyPageSchema,
  comments: BodyPageSchema,
})

const DefaultBranchRefSchema = z.object({ name: z.string() }).nullable()

const GhSignalsResponseSchema = z.object({
  data: z.object({
    repository: z.record(z.string(), z.unknown()),
  }),
})

const GhRemainingThreadsSchema = z.object({
  data: z.object({ repository: z.object({ pullRequest: z.object({ reviewThreads: ThreadPageSchema }) }) }),
})

const GhEarlierBodiesSchema = z.object({
  data: z.object({ repository: z.object({ pullRequest: z.record(z.string(), BodyPageSchema) }) }),
})

type BodyConnection = 'reviews' | 'comments'
type GhBodyPage = z.infer<typeof BodyPageSchema>
type GhPullRequestNode = z.infer<typeof GhPullRequestNodeSchema>
type GhAuthoredBody = z.infer<typeof AuthoredBodySchema>

const batchSize = 25
const stateMarkerPrefix = '<!-- code-review:state '

/**
 * Reads what decides whether a pull request can merge (state, checks, unresolved threads,
 * mergeability and the reviewer's verdict) for many pull requests in batched GraphQL queries.
 */
export class GhPullRequestSignalsReader {
  private readonly repo: string
  private readonly owner: string
  private readonly name: string
  private readonly execFile: ExecFileFn
  private readonly codec: ReviewCodec
  private readonly usageLimitParser = new ReviewerUsageLimitParser()

  constructor(props: GhPullRequestSignalsReaderProps) {
    const parsed = GhPullRequestSignalsReaderPropsSchema.parse(props)
    this.repo = parsed.repo
    ;[this.owner = '', this.name = ''] = parsed.repo.split('/')
    this.execFile = parsed.execFile
    this.codec = new JsonReviewCodec()
  }

  /** Signals keyed by pull request number, with the default branch name for callers that filter merged PRs by base. */
  async readMany(
    numbers: readonly number[],
    options: PullRequestSignalsOptions,
  ): Promise<{ defaultBranch: string | null; signals: Map<number, PullRequestStatus> }> {
    const signals = new Map<number, PullRequestStatus>()
    let defaultBranch: string | null = null

    for (let start = 0; start < numbers.length; start += batchSize) {
      const batch = numbers.slice(start, start + batchSize)
      const repository = await this.queryBatch(batch)
      defaultBranch ??= repository.defaultBranch

      for (const number of batch) {
        const node = repository.nodes.get(number)
        if (node !== undefined) signals.set(number, await this.toStatus(node, options))
      }
    }

    return { defaultBranch, signals }
  }

  async readOne(number: number, options: PullRequestSignalsOptions): Promise<PullRequestStatus> {
    const { signals } = await this.readMany([number], options)
    const status = signals.get(number)
    if (status === undefined) throw new PullRequestNotFoundError({ number, repo: this.repo })
    return status
  }

  private async queryBatch(
    numbers: readonly number[],
  ): Promise<{ defaultBranch: string | null; nodes: Map<number, GhPullRequestNode> }> {
    const aliases = numbers.map((number) => `pr${number}: pullRequest(number: ${number}) { ...PullRequestSignals }`)
    const query = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    defaultBranchRef { name }
    ${aliases.join('\n    ')}
  }
}
${pullRequestFragment}`

    const { stdout } = await this.execFile('gh', [
      'api',
      'graphql',
      '-f',
      `query=${query}`,
      '-f',
      `owner=${this.owner}`,
      '-f',
      `name=${this.name}`,
    ])
    const repository = GhSignalsResponseSchema.parse(JSON.parse(stdout)).data.repository
    const nodes = new Map<number, GhPullRequestNode>()

    for (const number of numbers) {
      const node = GhPullRequestNodeSchema.nullable().parse(repository[`pr${number}`] ?? null)
      if (node !== null) nodes.set(number, node)
    }

    const defaultBranchRef = DefaultBranchRefSchema.parse(repository.defaultBranchRef ?? null)
    return { defaultBranch: defaultBranchRef?.name ?? null, nodes }
  }

  private async toStatus(node: GhPullRequestNode, options: PullRequestSignalsOptions): Promise<PullRequestStatus> {
    const contexts = node.commits.nodes[0]?.commit.statusCheckRollup?.contexts
    const { unresolvedThreads, outdatedThreads } = await this.countUnresolvedThreads(node)
    const bodies = [...(await this.readAllBodies(node, 'reviews')), ...(await this.readAllBodies(node, 'comments'))]
    const { verdict, usageLimit } = this.readVerdict(bodies, options.reviewer)

    return {
      number: node.number,
      url: node.url,
      title: node.title,
      state: node.state === 'OPEN' ? 'open' : node.state === 'MERGED' ? 'merged' : 'closed',
      isDraft: node.isDraft,
      headSha: node.headRefOid,
      headRefName: node.headRefName,
      baseRefName: node.baseRefName,
      labels: node.labels.nodes.map((label) => label.name),
      mergeable: node.mergeable,
      mergeStateStatus: node.mergeStateStatus,
      checks: (contexts?.nodes ?? []).map((context) => this.toCheck(context)),
      checksTruncated: contexts?.pageInfo.hasNextPage ?? false,
      unresolvedThreads,
      outdatedThreads,
      reviewerVerdict: verdict,
      reviewerUsageLimit: usageLimit,
    }
  }

  private toCheck(context: z.infer<typeof CheckContextSchema>): PullRequestCheck {
    if (context.type === 'CheckRun') {
      return { name: context.name, status: context.status.toLowerCase(), conclusion: context.conclusion?.toLowerCase() ?? null }
    }
    const pending = context.state === 'PENDING' || context.state === 'EXPECTED'
    if (pending) return { name: context.context, status: 'pending', conclusion: null }
    const conclusion = context.state === 'SUCCESS' ? 'success' : 'failure'
    return { name: context.context, status: 'completed', conclusion }
  }

  private async countUnresolvedThreads(node: GhPullRequestNode): Promise<{ unresolvedThreads: number; outdatedThreads: number }> {
    const unresolved = [...node.reviewThreads.nodes.filter((thread) => !thread.isResolved)]
    let page = node.reviewThreads.pageInfo

    while (page.hasNextPage && page.endCursor !== null) {
      const { stdout } = await this.execFile('gh', [
        'api',
        'graphql',
        '-f',
        `query=${remainingThreadsQuery}`,
        '-f',
        `owner=${this.owner}`,
        '-f',
        `name=${this.name}`,
        '-F',
        `number=${node.number}`,
        '-f',
        `endCursor=${page.endCursor}`,
      ])
      const threads = GhRemainingThreadsSchema.parse(JSON.parse(stdout)).data.repository.pullRequest.reviewThreads
      unresolved.push(...threads.nodes.filter((thread) => !thread.isResolved))
      page = threads.pageInfo
    }

    return { unresolvedThreads: unresolved.length, outdatedThreads: unresolved.filter((thread) => thread.isOutdated).length }
  }

  private async readAllBodies(node: GhPullRequestNode, connection: BodyConnection): Promise<GhAuthoredBody[]> {
    const first: GhBodyPage = node[connection]
    const bodies = [...first.nodes]
    let page = first.pageInfo

    while (page.hasPreviousPage && page.startCursor !== null) {
      const { stdout } = await this.execFile('gh', [
        'api',
        'graphql',
        '-f',
        `query=${earlierBodiesQueryTemplate.replace('__CONNECTION__', connection)}`,
        '-f',
        `owner=${this.owner}`,
        '-f',
        `name=${this.name}`,
        '-F',
        `number=${node.number}`,
        '-f',
        `startCursor=${page.startCursor}`,
      ])
      const earlier = GhEarlierBodiesSchema.parse(JSON.parse(stdout)).data.repository.pullRequest[connection]
      if (earlier === undefined) break
      bodies.push(...earlier.nodes)
      page = earlier.pageInfo
    }

    return bodies
  }

  private readVerdict(
    entries: readonly GhAuthoredBody[],
    reviewer: string | undefined,
  ): { verdict: PullRequestStatus['reviewerVerdict']; usageLimit: PullRequestStatus['reviewerUsageLimit'] } {
    const none = { verdict: null, usageLimit: null }
    if (reviewer === undefined) return none
    const newestFirst = entries
      .filter((entry) => this.isReviewer(entry.author, reviewer) && entry.body.includes(stateMarkerPrefix))
      .sort((a, b) => (b.updatedAt ?? b.createdAt).localeCompare(a.updatedAt ?? a.createdAt))

    for (const entry of newestFirst) {
      try {
        const state = this.codec.parseState(entry.body)
        if (state !== null) {
          const usageLimit = state.outcome === 'INCOMPLETE' ? this.usageLimitParser.parse(entry.body) : null
          return { verdict: { sha: state.sha, outcome: state.outcome }, usageLimit }
        }
      } catch {
        return none
      }
    }

    return none
  }

  private isReviewer(author: GhAuthoredBody['author'], reviewer: string): boolean {
    if (author === null) return false
    if (reviewer.endsWith('[bot]')) return author.type === 'Bot' && `${author.login.replace(/\[bot\]$/, '')}[bot]` === reviewer
    return author.type === 'User' && author.login === reviewer
  }
}
