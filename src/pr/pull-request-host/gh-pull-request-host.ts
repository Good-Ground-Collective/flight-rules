import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { RepositorySlugSchema } from '../../git/repository/repository-slug.schema.js'
import type { ExecFileFn } from './exec-file.js'
import { JsonReviewCodec, type ReviewCodec } from '../../code-review/review-codec.js'
import {
  DefaultPullRequestBuilder,
  PullRequestTemplateSchema,
  type PullRequestBuilder,
  type PullRequestTemplate,
} from '../../git/pr-template/pr-template.js'
import type {
  CreatedPullRequest,
  EditedPullRequest,
  ListReviewThreadsOptions,
  MergeOutcome,
  MergePullRequestOptions,
  OpenPullRequest,
  PullRequestAttachOptions,
  PullRequestComment,
  PullRequestEdit,
  PullRequestHost,
  PullRequestThreads,
  RerunReview,
  RerunReviewOptions,
  ReviewerRequestResult,
  ReviewThread,
  ReviewThreadComment,
  ReviewThreadReply,
  UnsentAttachment,
  UpdateBranchResult,
} from './pull-request-host.js'
import { GitHubIssueRefCodec, type IssueRefCodec } from '../../git/issue-ref/github-issue-ref-codec.js'
import { InvalidIssueRefError } from '../../git/issue-ref/invalid-issue-ref-error.js'
import { GhPullRequestSignalsReader } from './gh-pull-request-signals-reader.js'
import type { PullRequestSignals, PullRequestSignalsOptions, PullRequestStatus } from './pull-request-signals.schema.js'
import { GhCommitMessagesSchema } from './commit-messages.schema.js'
import { GhCommandFailure } from './gh-command-failure.js'
import { GhBranchUpdater } from './gh-branch-updater.js'
import { GhReviewerRunRerunner } from './gh-reviewer-run-rerunner.js'
import { MergeNotConfirmedError } from './pull-request-host-errors.js'

const GhPullRequestHostPropsSchema = z.object({
  repo: RepositorySlugSchema,
  cwd: z.string().min(1).optional(),
  env: z.custom<NodeJS.ProcessEnv>(
    (value): value is NodeJS.ProcessEnv =>
      typeof value === 'object' && value !== null && !Array.isArray(value),
  ).optional(),
  githubToken: z.custom<() => Promise<string | undefined>>((value) => typeof value === 'function').optional(),
  evictGithubToken: z.custom<() => void>((value) => typeof value === 'function').optional(),
})

export type GhPullRequestHostProps = z.input<typeof GhPullRequestHostPropsSchema> & {
  builder?: PullRequestBuilder
  execFileFn?: ExecFileFn
}

const GhPullRequestListSchema = z.array(
  z.object({
    number: z.number(),
    url: z.string(),
    headRefName: z.string(),
    baseRefName: z.string(),
    title: z.string(),
  }),
)

const GhPullRequestStateListSchema = z.array(
  z.object({
    number: z.number(),
    headRefName: z.string(),
    baseRefName: z.string(),
    title: z.string(),
    state: z.enum(['OPEN', 'MERGED', 'CLOSED']),
  }),
)

const reviewThreadsQuery = `query($owner: String!, $name: String!, $number: Int!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      number url title body headRefName headRefOid baseRefName
      author { login }
      reviewThreads(first: 100, after: $endCursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id isResolved isOutdated path line originalLine
          comments(first: 100) {
            totalCount
            nodes { id url body createdAt author { type: __typename login } }
          }
        }
      }
    }
  }
}`

const replyToReviewThreadMutation = `mutation($id: ID!, $body: String!) {
  addPullRequestReviewThreadReply(input: {pullRequestReviewThreadId: $id, body: $body}) {
    comment { id url }
  }
}`

/** Reads the merge outcome through GraphQL, since `gh pr view --json` has no merge-queue field. */
const mergeOutcomeQuery = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      state
      autoMergeRequest { enabledAt }
      mergeQueueEntry { id }
    }
  }
}`

/** gh refuses `--delete-branch` when the base branch has a merge queue, so the flag is dropped there. */
const mergeQueueQuery = `query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) { isMergeQueueEnabled }
  }
}`

const GhMergeQueueSchema = z.object({
  data: z.object({ repository: z.object({ pullRequest: z.object({ isMergeQueueEnabled: z.boolean() }) }) }),
})

const GhMergeOutcomeSchema = z.object({
  data: z.object({
    repository: z.object({
      pullRequest: z.object({
        state: z.enum(['OPEN', 'MERGED', 'CLOSED']),
        autoMergeRequest: z.object({}).passthrough().nullable(),
        mergeQueueEntry: z.object({}).passthrough().nullable(),
      }),
    }),
  }),
})

const GhReplyToReviewThreadSchema = z.object({
  data: z.object({
    addPullRequestReviewThreadReply: z.object({
      comment: z.object({ id: z.string(), url: z.string() }),
    }),
  }),
})

const GhReviewThreadsPageSchema = z.object({
  data: z.object({
    repository: z.object({
      pullRequest: z.object({
        number: z.number(),
        url: z.string(),
        title: z.string(),
        body: z.string(),
        headRefName: z.string(),
        headRefOid: z.string(),
        baseRefName: z.string(),
        author: z.object({ login: z.string() }).nullable(),
        reviewThreads: z.object({
          pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
          nodes: z.array(
            z.object({
              id: z.string(),
              isResolved: z.boolean(),
              isOutdated: z.boolean(),
              path: z.string(),
              line: z.number().nullable(),
              originalLine: z.number().nullable(),
              comments: z.object({
                totalCount: z.number(),
                nodes: z.array(
                  z.object({
                    id: z.string(),
                    url: z.string(),
                    body: z.string(),
                    createdAt: z.string(),
                    author: z.object({ type: z.string(), login: z.string() }).nullable(),
                  }),
                ),
              }),
            }),
          ),
        }),
      }),
    }),
  }),
})

type GhReviewThreadsPage = z.infer<typeof GhReviewThreadsPageSchema>
type GhReviewThreadNode = GhReviewThreadsPage['data']['repository']['pullRequest']['reviewThreads']['nodes'][number]

const pullUrl = /\/pull\/(\d+)\b/

/** gh printed no recognizable pull request URL on stdout, so the create/comment result cannot be reported back to the caller. */
export class GhOutputParseError extends Error {
  override name = 'GhOutputParseError'

  constructor(stdout: string) {
    super(`gh did not print a pull request URL on stdout: ${JSON.stringify(stdout)}`)
  }
}

/** Large enough for a batch of discussion-heavy pull requests; execFile's 1 MiB default overflows. */
export const defaultMaxBuffer = 64 * 1024 * 1024

/**
 * Opens pull requests and posts comments by shelling out to the `gh` CLI, so
 * screenshots and video reach a PR through `--attach` — an upload path
 * Octokit cannot reach. When `githubToken` is supplied, an installation token
 * is overlaid as GH_TOKEN on each gh child's environment only (never on
 * `process.env`), and a 401 evicts the cached token and retries once. Without
 * `githubToken`, gh's own keyring or the inherited GH_TOKEN/GITHUB_TOKEN is used.
 */
export class GhPullRequestHost implements PullRequestHost {
  private readonly repo: string
  private readonly issueRefs: IssueRefCodec
  private readonly builder: PullRequestBuilder
  private readonly codec: ReviewCodec
  private readonly execFile: ExecFileFn
  private readonly actsAsApp: boolean
  private readonly signalReader: GhPullRequestSignalsReader
  private readonly rerunner: GhReviewerRunRerunner
  private readonly branchUpdater: GhBranchUpdater

  constructor(props: GhPullRequestHostProps) {
    const parsed = GhPullRequestHostPropsSchema.parse(props)
    this.repo = parsed.repo
    const [owner = '', name = ''] = this.repo.split('/')
    this.issueRefs = new GitHubIssueRefCodec({ owner, repo: name })
    this.builder = props.builder ?? new DefaultPullRequestBuilder()
    this.codec = new JsonReviewCodec()

    const promisified = promisify(execFile)
    const cwd = parsed.cwd ?? process.cwd()
    const env = { ...(props.env ?? process.env) }
    const runAsOwner = async (file: string, args: readonly string[]) => {
      return promisified(file, [...args], { cwd, env, maxBuffer: defaultMaxBuffer })
    }
    const run = async (file: string, args: readonly string[]) => {
      const token = await parsed.githubToken?.()
      const childEnv = token === undefined ? env : { ...env, GH_TOKEN: token }
      return promisified(file, [...args], { cwd, env: childEnv, maxBuffer: defaultMaxBuffer })
    }
    const runWithTokenRetry: ExecFileFn = async (file, args, options) => {
      if (options?.asOwner === true) return runAsOwner(file, args)
      try {
        return await run(file, args)
      } catch (error) {
        if (parsed.githubToken === undefined || !this.isUnauthorized(error)) throw error
        if (!this.mayRetryAfterUnauthorized(args, error)) throw error
        parsed.evictGithubToken?.()
        return run(file, args)
      }
    }
    this.execFile = props.execFileFn ?? runWithTokenRetry
    this.actsAsApp = parsed.githubToken !== undefined
    this.signalReader = new GhPullRequestSignalsReader({ repo: this.repo, execFile: this.execFile })
    this.rerunner = new GhReviewerRunRerunner({ repo: this.repo, execFile: this.execFile })
    this.branchUpdater = new GhBranchUpdater({ repo: this.repo, execFile: this.execFile })
  }

  async createPullRequest(input: PullRequestTemplate, options?: PullRequestAttachOptions): Promise<CreatedPullRequest> {
    const template = PullRequestTemplateSchema.parse(input)
    const { title, body } = this.builder.build(template)
    const attach = options?.attach ?? []

    const attachOnCreate = this.actsAsApp ? [] : attach
    const opened = await this.withBodyFile(body, (bodyFile) =>
      this.runCreate(template, title, bodyFile, attachOnCreate),
    )
    const unsentAttachments = this.actsAsApp ? await this.attachAsOwner(opened.number, attach, body) : []
    const created: CreatedPullRequest = unsentAttachments.length === 0 ? opened : { ...opened, unsentAttachments }

    for (const reviewer of template.reviewers) {
      try {
        await this.execFile('gh', ['pr', 'edit', created.url, '--add-reviewer', reviewer])
      } catch {
        // best-effort: a self-review or unknown login must not fail an otherwise-created PR
      }
    }

    return created
  }

  async commentOnPullRequest(number: number, body: string, options?: PullRequestAttachOptions): Promise<PullRequestComment> {
    const attach = options?.attach ?? []

    const { stdout } = await this.withBodyFile(body, (bodyFile) =>
      this.execFile('gh', [
        'pr',
        'comment',
        String(number),
        '--repo',
        this.repo,
        '--body-file',
        bodyFile,
        ...attach.flatMap((spec) => ['--attach', spec]),
      ]),
    )

    return { url: stdout.trim() }
  }

  async editPullRequest(number: number, changes: PullRequestEdit): Promise<EditedPullRequest> {
    const title = changes.title === undefined ? [] : ['--title', changes.title]
    const edit = (bodyArgs: string[]) => this.execFile('gh', ['pr', 'edit', String(number), '--repo', this.repo, ...title, ...bodyArgs])
    const { stdout } =
      changes.body === undefined ? await edit([]) : await this.withBodyFile(changes.body, (bodyFile) => edit(['--body-file', bodyFile]))
    const url = stdout.trim().split('\n').at(-1)?.trim() ?? ''
    return { number, url: url === '' ? `https://github.com/${this.repo}/pull/${number}` : url }
  }

  async listOpenPullRequestsForTickets(ticketIds: readonly string[]): Promise<OpenPullRequest[]> {
    const { stdout } = await this.execFile('gh', [
      'pr',
      'list',
      '--repo',
      this.repo,
      '--state',
      'open',
      '--limit',
      '200',
      '--json',
      'number,url,headRefName,baseRefName,title',
    ])
    const open = GhPullRequestListSchema.parse(JSON.parse(stdout))

    return this.matchTickets(open, ticketIds)
  }

  async pullRequestSignalsForTickets(
    ticketIds: readonly string[],
    options: PullRequestSignalsOptions,
  ): Promise<PullRequestSignals[]> {
    const open = await this.listPullRequestsByState('open')
    const merged = await this.listPullRequestsByState('merged')
    const byNumber = new Map([...open, ...merged].map((candidate) => [candidate.number, candidate]))
    const candidates = [...byNumber.values()].filter((candidate) => candidate.state !== 'CLOSED')
    const matches = this.matchTickets(candidates, ticketIds)
    if (matches.length === 0) return []

    const numbers = [...new Set(matches.map((match) => match.number))]
    const { defaultBranch, signals } = await this.signalReader.readMany(numbers, options)

    return matches.flatMap((match) => {
      const status = signals.get(match.number)
      if (status === undefined) return []
      if (status.state === 'closed') return []
      if (status.state === 'merged' && status.baseRefName !== defaultBranch) return []
      return [{ ticket: match.ticket, ...status }]
    })
  }

  async pullRequestSignals(number: number, options: PullRequestSignalsOptions): Promise<PullRequestStatus> {
    return this.signalReader.readOne(number, options)
  }

  async mergePullRequest(number: number, options: MergePullRequestOptions): Promise<MergeOutcome> {
    const deleteBranch = options.deleteBranch && !GhMergeQueueSchema.parse(JSON.parse(await this.pullRequestQuery(mergeQueueQuery, number))).data.repository.pullRequest.isMergeQueueEnabled
    await this.execFile('gh', [
      'pr',
      'merge',
      String(number),
      '--repo',
      this.repo,
      `--${options.method}`,
      '--match-head-commit',
      options.expectedHeadOid,
      ...(deleteBranch ? ['--delete-branch'] : []),
      ...(options.body === undefined || options.method === 'rebase' ? [] : ['--body', options.body]),
    ])
    const stdout = await this.pullRequestQuery(mergeOutcomeQuery, number)
    const pullRequest = GhMergeOutcomeSchema.parse(JSON.parse(stdout)).data.repository.pullRequest
    if (pullRequest.state === 'MERGED') return 'merged'
    if (pullRequest.mergeQueueEntry !== null) return 'queued'
    if (pullRequest.autoMergeRequest !== null) return 'auto-merge-enabled'
    throw new MergeNotConfirmedError({ number, state: pullRequest.state })
  }

  async updateBranch(number: number, expectedHeadSha: string): Promise<UpdateBranchResult> {
    return this.branchUpdater.update(number, expectedHeadSha)
  }

  async commits(number: number): Promise<Array<{ headline: string; body: string }>> {
    const { stdout } = await this.execFile('gh', ['api', '--paginate', '--slurp', `repos/${this.repo}/pulls/${number}/commits?per_page=100`])
    return GhCommitMessagesSchema.parse(JSON.parse(stdout))
      .flat()
      .map(({ commit }) => {
        const [headline = '', ...rest] = commit.message.split('\n')
        return { headline, body: rest.join('\n').replace(/^\n/, '') }
      })
  }

  async defaultBranch(): Promise<string> {
    const { stdout } = await this.execFile('gh', [
      'repo',
      'view',
      this.repo,
      '--json',
      'defaultBranchRef',
      '--jq',
      '.defaultBranchRef.name',
    ])
    return stdout.trim()
  }

  async requestReviewers(number: number, logins: readonly string[]): Promise<ReviewerRequestResult> {
    const result: ReviewerRequestResult = { number, requested: [], failed: [] }

    for (const login of logins) {
      try {
        await this.execFile('gh', ['pr', 'edit', String(number), '--repo', this.repo, '--add-reviewer', login])
        result.requested.push(login)
      } catch (err) {
        result.failed.push({ login, error: new GhCommandFailure({ error: err }).describe() })
      }
    }

    return result
  }

  async rerunReview(number: number, options: RerunReviewOptions): Promise<RerunReview> {
    return this.rerunner.rerun(number, options)
  }

  async listReviewThreads(number: number, options: ListReviewThreadsOptions): Promise<PullRequestThreads> {
    const [owner = '', name = ''] = this.repo.split('/')
    let first: GhReviewThreadsPage['data']['repository']['pullRequest'] | undefined
    const nodes: GhReviewThreadNode[] = []
    let cursor: string | undefined

    for (;;) {
      const { stdout } = await this.execFile('gh', [
        'api',
        'graphql',
        '-f',
        `query=${reviewThreadsQuery}`,
        '-f',
        `owner=${owner}`,
        '-f',
        `name=${name}`,
        '-F',
        `number=${number}`,
        ...(cursor === undefined ? [] : ['-f', `endCursor=${cursor}`]),
      ])
      const { reviewThreads, ...header } = GhReviewThreadsPageSchema.parse(JSON.parse(stdout)).data.repository.pullRequest
      first ??= { ...header, reviewThreads }
      nodes.push(...reviewThreads.nodes)

      if (!reviewThreads.pageInfo.hasNextPage || reviewThreads.pageInfo.endCursor === null) break
      cursor = reviewThreads.pageInfo.endCursor
    }

    const trusted = new Set(options.trustedAuthors)
    return {
      pullRequest: {
        number: first.number,
        url: first.url,
        title: first.title,
        body: first.body,
        headRefName: first.headRefName,
        headRefOid: first.headRefOid,
        baseRefName: first.baseRefName,
        authorLogin: first.author?.login ?? 'ghost',
      },
      threads: nodes.map((node) => this.toReviewThread(node, trusted)),
    }
  }

  async replyToReviewThread(threadId: string, body: string): Promise<ReviewThreadReply> {
    const { stdout } = await this.withBodyFile(body, (bodyFile) =>
      this.execFile('gh', [
        'api',
        'graphql',
        '-f',
        `query=${replyToReviewThreadMutation}`,
        '-f',
        `id=${threadId}`,
        '-F',
        `body=@${bodyFile}`,
      ]),
    )
    return GhReplyToReviewThreadSchema.parse(JSON.parse(stdout)).data.addPullRequestReviewThreadReply.comment
  }

  private async pullRequestQuery(query: string, number: number): Promise<string> {
    const [owner = '', name = ''] = this.repo.split('/')
    const { stdout } = await this.execFile('gh', ['api', 'graphql', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `number=${number}`])
    return stdout
  }

  private toReviewThread(node: GhReviewThreadNode, trusted: ReadonlySet<string>): ReviewThread {
    const comments: ReviewThreadComment[] = node.comments.nodes.map((comment) => ({
      id: comment.id,
      url: comment.url,
      authorLogin: (comment.author?.login ?? 'ghost').replace(/\[bot\]$/, ''),
      authorType: comment.author?.type === 'Bot' ? 'Bot' : 'User',
      body: comment.body,
      createdAt: comment.createdAt,
    }))
    const root = comments[0]
    let finding: ReviewThread['finding'] = null
    let markerError: string | null = null

    if (root !== undefined && this.isTrusted(root, trusted)) {
      try {
        finding = this.codec.parseFinding(root.body)
      } catch (err) {
        markerError = err instanceof Error ? err.message : String(err)
      }
    }

    return {
      id: node.id,
      path: node.path,
      line: node.line,
      originalLine: node.originalLine,
      isResolved: node.isResolved,
      isOutdated: node.isOutdated,
      commentsTruncated: node.comments.totalCount > node.comments.nodes.length,
      comments,
      finding,
      markerError,
    }
  }

  /**
   * GitHub reports a Bot author as `name` in GraphQL and `name[bot]` in REST, so a Bot matches either form of its
   * login; a `name[bot]` entry never matches a User.
   */
  private isTrusted(author: ReviewThreadComment, trusted: ReadonlySet<string>): boolean {
    if (trusted.has(author.authorLogin)) return true
    return author.authorType === 'Bot' && trusted.has(`${author.authorLogin}[bot]`)
  }

  private async listPullRequestsByState(state: 'open' | 'merged') {
    const { stdout } = await this.execFile('gh', [
      'pr',
      'list',
      '--repo',
      this.repo,
      '--state',
      state,
      '--limit',
      '200',
      '--json',
      'number,headRefName,baseRefName,title,state',
    ])
    return GhPullRequestStateListSchema.parse(JSON.parse(stdout))
  }

  private matchTickets<T extends { headRefName: string; title: string }>(
    candidates: readonly T[],
    ticketIds: readonly string[],
  ): (T & { ticket: string })[] {
    return ticketIds.flatMap((ticket) => {
      const id = this.escapeRegExp(this.branchTicketId(ticket))
      const branch = new RegExp(`^[a-z]+/${id}(-|$)`)
      const titleScope = new RegExp(`^[a-z]+\\(${id}\\)!?:`)
      return candidates
        .filter((candidate) => branch.test(candidate.headRefName) || titleScope.test(candidate.title))
        .map((candidate) => ({ ticket, ...candidate }))
    })
  }

  /**
   * The id this repository's branches and titles carry for a ticket: an issue of this very repository,
   * written `n`, `#n` or `owner/repo#n`, is its bare number; any other id is left as it is. The match keeps
   * the original id, so tickets sharing a number (`7` and `acme/web#7`) each get the pull request.
   */
  private branchTicketId(ticket: string): string {
    try {
      return this.issueRefs.format(this.issueRefs.parse(ticket))
    } catch (err) {
      if (err instanceof InvalidIssueRefError) return ticket
      throw err
    }
  }

  private escapeRegExp(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  private async runCreate(
    template: PullRequestTemplate,
    title: string,
    bodyFile: string,
    attach: readonly string[],
  ): Promise<CreatedPullRequest> {
    const args = [
      'pr',
      'create',
      '--repo',
      this.repo,
      '--base',
      template.baseBranch,
      '--head',
      template.headBranch,
      '--title',
      title,
      '--body-file',
      bodyFile,
      ...template.labels.flatMap((label) => ['--label', label]),
      ...attach.flatMap((spec) => ['--attach', spec]),
    ]

    try {
      const { stdout } = await this.execFile('gh', args)
      return this.parseCreated(stdout)
    } catch (err) {
      // A failed --attach upload can still leave the PR created; treat a printed URL as success.
      const failure = new GhCommandFailure({ error: err })
      const partialStdout = failure.stdout
      if (partialStdout !== undefined && pullUrl.test(partialStdout)) {
        const partialStderr = failure.stderr
        if (partialStderr !== undefined && partialStderr.length > 0) {
          process.stderr.write(partialStderr)
        }
        return this.parseCreated(partialStdout)
      }
      throw err
    }
  }

  /**
   * Gives an already-opened pull request its attachments with the owner's gh login, one upload per file so each
   * failure is attributed to its own file. GitHub's upload endpoint rejects installation tokens, so the pull
   * request itself is always opened by the app and only the evidence is sent by the owner.
   */
  private async attachAsOwner(number: number, attach: readonly string[], body: string): Promise<UnsentAttachment[]> {
    const unsent: UnsentAttachment[] = []

    for (const attachment of attach) {
      try {
        // The rendered body is passed again so gh rewrites its `![caption](path)` references to the uploaded URLs.
        await this.withBodyFile(body, (bodyFile) =>
          this.execFile('gh', ['pr', 'edit', String(number), '--repo', this.repo, '--body-file', bodyFile, '--attach', attachment], { asOwner: true }),
        )
      } catch (err) {
        unsent.push({ attachment, reason: new GhCommandFailure({ error: err }).describe() })
      }
    }

    return unsent
  }

  private parseCreated(stdout: string): CreatedPullRequest {
    const url = stdout.trim()
    const match = pullUrl.exec(url)
    if (match?.[1] === undefined) throw new GhOutputParseError(url)
    return { number: Number(match[1]), url }
  }

  private async withBodyFile<T>(body: string, run: (bodyFile: string) => Promise<T>): Promise<T> {
    const dir = await mkdtemp(join(tmpdir(), 'flight-rules-'))
    const bodyFile = join(dir, 'body.md')
    try {
      await writeFile(bodyFile, body, 'utf8')
      return await run(bodyFile)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  /**
   * A `gh api` call is an idempotent read or a request GitHub rejected before acting, so a 401 is always safe to
   * repeat with a fresh token even when stdout holds a JSON error body. Any other subcommand that already printed
   * output did visible work (such as creating a pull request before a failed `--attach` upload), and repeating it
   * would duplicate that work.
   */
  private mayRetryAfterUnauthorized(args: readonly string[], error: unknown): boolean {
    if (args[0] === 'api') return true
    const printed = new GhCommandFailure({ error }).stdout
    return printed === undefined || printed === ''
  }

  private isUnauthorized(error: unknown): boolean {
    if (typeof error !== 'object' || error === null || !('stderr' in error)) return false
    return /HTTP 401/.test(String(error.stderr))
  }
}
