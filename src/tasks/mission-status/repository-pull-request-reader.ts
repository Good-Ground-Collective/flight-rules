import { z } from 'zod'
import { MergePolicyEvaluator } from '../../pr/merge-policy/merge-policy-evaluator.js'
import { MergePolicySchema, type MergeDecision } from '../../pr/merge-policy/merge-policy.schema.js'
import type { LoadedMergePolicy, MergePolicySource } from '../../pr/merge-policy/repository-merge-policy-source.js'
import type { PullRequestHost } from '../../pr/pull-request-host/pull-request-host.js'
import { PullRequestHostSelector } from '../../pr/pull-request-host/pull-request-host-selector.js'
import { PullRequestHostNotConfiguredError } from './mission-status-errors.js'
import { MergeDecisionKey } from './merge-decision-key.js'
import type { MissionPullRequest, PullRequestSignalsState } from './mission-classifier.js'
import type { MissionRepository } from '@good-ground-collective/agentic-communication-standards'

const PropsSchema = z.object({
  getPrHost: z.custom<() => PullRequestHost>((value) => typeof value === 'function').optional(),
  getPrHostFor: z.custom<(repository: string) => PullRequestHost>((value) => typeof value === 'function').optional(),
  getMergePolicySource: z.custom<(cwd: string, defaultBranch: string) => MergePolicySource>((value) => typeof value === 'function'),
  repository: z.string().optional().describe('The `repo` from config, which `getPrHost` is bound to.'),
})

export type RepositoryPullRequestReaderProps = z.input<typeof PropsSchema>

export interface RepositoryReadout {
  prs: MissionPullRequest[]
  decisions: Record<string, MergeDecision>
  state: PullRequestSignalsState
  summary: MissionRepository | null
  warnings: string[]
}

export interface RepositoryReadRequest {
  /** Null reads the launch repository for a mission that names none. */
  repository: string | null
  clonePath: string
  ticketIds: string[]
}

/**
 * Reads one repository's pull request signals, default branch and merge policy. The policy comes from the
 * repository's own clone and only counts when that clone's `origin` is the repository; a failed read
 * degrades to a state and a warning that name the repository, never to a throw.
 */
export class RepositoryPullRequestReader {
  private readonly props: z.output<typeof PropsSchema>
  private readonly evaluator = new MergePolicyEvaluator()
  private readonly hosts: PullRequestHostSelector

  constructor(props: RepositoryPullRequestReaderProps) {
    this.props = PropsSchema.parse(props)
    this.hosts = new PullRequestHostSelector({
      ...(this.props.getPrHost === undefined ? {} : { getPrHost: this.props.getPrHost }),
      ...(this.props.getPrHostFor === undefined ? {} : { getPrHostFor: this.props.getPrHostFor }),
      ...(this.props.repository === undefined ? {} : { repository: this.props.repository }),
    })
  }

  async read(request: RepositoryReadRequest): Promise<RepositoryReadout> {
    const { repository, clonePath, ticketIds } = request
    let host: PullRequestHost
    try {
      const selected = this.hosts.select(repository)
      if (selected === undefined) throw new PullRequestHostNotConfiguredError('no pull request host is configured')
      host = selected
    } catch (error) {
      return this.unavailable(request, this.describe(error), 'unconfigured')
    }

    try {
      const defaultBranch = await host.defaultBranch()
      const source = this.props.getMergePolicySource(clonePath, defaultBranch)
      const loaded = await this.pinToRepository(source, repository, await source.read())
      const hostIds = new Map(ticketIds.map((id) => [this.hostId(id, repository), id] as const))
      const signals = await host.pullRequestSignalsForTickets([...hostIds.keys()], { reviewer: loaded.policy.reviewer })
      const prs = signals.map((pr) => ({ ...pr, ticket: hostIds.get(pr.ticket) ?? pr.ticket, repository }))
      const warning = loaded.warning === null ? null : this.prefixWithRepository(repository, loaded.warning)

      return {
        prs,
        decisions: this.decide(repository, loaded, prs),
        state: 'available',
        summary: this.summary(repository, clonePath, 'available', loaded.policy.mode, warning),
        warnings: warning === null ? [] : [warning],
      }
    } catch (error) {
      return this.unavailable(request, this.describe(error), 'failed')
    }
  }

  /**
   * The id a repository's own host knows a ticket by: a qualified id (`owner/repo#n`) naming this very
   * repository is the bare number there, since its branches and titles carry the number alone.
   */
  private hostId(id: string, repository: string | null): string {
    const qualified = /^([^/#]+\/[^/#]+)#(\d+)$/.exec(id)
    if (qualified === null || repository === null || qualified[1]?.toLowerCase() !== repository.toLowerCase()) return id
    return qualified[2] ?? id
  }

  private async pinToRepository(source: MergePolicySource, repository: string | null, loaded: LoadedMergePolicy): Promise<LoadedMergePolicy> {
    if (repository === null) return loaded
    const origin = await source.originRepository()
    const originName = origin === null ? null : origin.split('/').slice(1).join('/')
    if (originName === repository.toLowerCase()) return loaded
    return {
      policy: MergePolicySchema.parse({ v: 1 }),
      warning: `the origin remote (${origin ?? 'unknown'}) is not ${repository}; merging is disabled`,
    }
  }

  private decide(repository: string | null, loaded: LoadedMergePolicy, prs: MissionPullRequest[]): Record<string, MergeDecision> {
    const decisions: Record<string, MergeDecision> = {}
    for (const pr of prs) {
      if (pr.state === 'open') decisions[MergeDecisionKey.of(repository, pr.number)] = this.evaluator.evaluate(loaded.policy, pr)
    }
    return decisions
  }

  private unavailable(request: RepositoryReadRequest, reason: string, state: PullRequestSignalsState): RepositoryReadout {
    const warning = request.repository === null ? `PR signals were unavailable: ${reason}` : `PR signals were unavailable for ${request.repository}: ${reason}`
    return {
      prs: [],
      decisions: {},
      state,
      summary: this.summary(request.repository, request.clonePath, state, null, warning),
      warnings: [warning],
    }
  }

  private summary(
    repository: string | null,
    clonePath: string,
    signals: PullRequestSignalsState,
    policyMode: MissionRepository['policyMode'],
    warning: string | null,
  ): MissionRepository | null {
    if (repository === null) return null
    return { repository, clonePath, signals, policyMode, warning }
  }

  private prefixWithRepository(repository: string | null, warning: string): string {
    return repository === null ? warning : `${repository}: ${warning}`
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
  }
}
