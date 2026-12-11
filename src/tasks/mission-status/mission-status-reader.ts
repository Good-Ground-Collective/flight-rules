import { z } from 'zod'
import { MergePolicyEvaluator } from '../../pr/merge-policy/merge-policy-evaluator.js'
import type { MergeDecision, MergePolicy } from '../../pr/merge-policy/merge-policy.schema.js'
import { RepositoryMergePolicySource } from '../../pr/merge-policy/repository-merge-policy-source.js'
import type { PullRequestHost } from '../../pr/pull-request-host/pull-request-host.js'
import type { PullRequestSignals } from '../../pr/pull-request-host/pull-request-signals.schema.js'
import type { TaskTracker } from '../task-tracker/task-tracker.js'
import type { MissionRun } from '../mission-run/mission-run.schema.js'
import { TicketStatusClassifier } from '../ticket-status/ticket-status-classifier.js'
import { MissionClassifier, type MissionClassifierInput, type MissionEpic, type MissionTicket, type PullRequestSignalsState } from './mission-classifier.js'
import type { MissionStatus } from './mission-status.schema.js'

const PropsSchema = z.object({
  getTracker: z.custom<() => TaskTracker>((value) => typeof value === 'function'),
  getPrHost: z.custom<() => PullRequestHost>((value) => typeof value === 'function').optional(),
  getConfig: z
    .custom<() => { inProgressStatus?: string | undefined; inReviewStatus?: string | undefined; maxTicketsInFlight?: number | undefined }>((value) => typeof value === 'function')
    .optional(),
  cwd: z.string().min(1),
})

export type MissionStatusReaderProps = z.input<typeof PropsSchema>

/** A mission's scope after its epics were fetched and planned. */
export interface MissionScope {
  kind: 'epic' | 'initiative'
  id: string
  title: string
  epicOrder: string[]
  tickets: MissionTicket[]
  epics?: MissionEpic[]
  plan: MissionClassifierInput['plan']
  /** The stored run for this scope in this checkout, if one was started. */
  run?: MissionRun | null
}

interface PullRequestReadout {
  prs: PullRequestSignals[]
  decisions: Record<number, MergeDecision>
  prSignals: PullRequestSignalsState
  warnings: string[]
}

export interface MissionStatusReader {
  read(scope: MissionScope): Promise<MissionStatus>
}

/**
 * Gathers what the classifier cannot fetch itself: the status of blockers outside the mission, pull request
 * signals, and the merge policy read from the default branch. Missing pull request data never stops a status;
 * it degrades to a warning and the affected tickets wait.
 */
export class TrackerMissionStatusReader implements MissionStatusReader {
  private readonly props: z.output<typeof PropsSchema>

  constructor(props: MissionStatusReaderProps) {
    this.props = PropsSchema.parse(props)
  }

  async read(scope: MissionScope): Promise<MissionStatus> {
    const config = this.props.getConfig?.() ?? {}
    const statuses = new TicketStatusClassifier(config)
    const openIds = scope.tickets.filter((ticket) => statuses.classify(ticket.status) !== 'done').map((ticket) => ticket.id)

    const externalBlockerStatus = await this.externalBlockerStatus(scope, statuses)
    const readout = await this.readPullRequests(openIds)

    const classifier = new MissionClassifier(config)
    return classifier.classify({
      scope: { kind: scope.kind, id: scope.id, title: scope.title },
      epicOrder: scope.epicOrder,
      plan: { ...scope.plan, warnings: [...scope.plan.warnings, ...externalBlockerStatus.warnings, ...readout.warnings] },
      tickets: scope.tickets,
      epics: scope.epics ?? [],
      externalBlockerStatus: externalBlockerStatus.statuses,
      prs: readout.prs,
      decisions: readout.decisions,
      prSignals: readout.prSignals,
      run: scope.run ?? null,
      maxTicketsInFlight: config.maxTicketsInFlight,
    })
  }

  private async externalBlockerStatus(
    scope: MissionScope,
    statuses: TicketStatusClassifier,
  ): Promise<{ statuses: Record<string, 'done' | 'open'>; warnings: string[] }> {
    const inScope = new Set(scope.tickets.map((ticket) => ticket.id))
    const blockers = [...new Set(scope.plan.crossEpicEdges.map((edge) => edge.blockedBy))].filter((id) => !inScope.has(id))
    const tracker = this.props.getTracker()
    const result: Record<string, 'done' | 'open'> = {}
    const warnings: string[] = []

    await Promise.all(
      blockers.map(async (id) => {
        try {
          result[id] = statuses.classify(await tracker.getTicketStatus(id)) === 'done' ? 'done' : 'open'
        } catch (error) {
          result[id] = 'open'
          warnings.push(`could not read blocker ${id}; treating it as open: ${this.describe(error)}`)
        }
      }),
    )

    return { statuses: result, warnings }
  }

  private async readPullRequests(openIds: string[]): Promise<PullRequestReadout> {
    const unavailable = (reason: string, prSignals: PullRequestSignalsState): PullRequestReadout => ({
      prs: [],
      decisions: {},
      prSignals,
      warnings: [`PR signals were unavailable: ${reason}`],
    })

    let host: PullRequestHost
    try {
      if (this.props.getPrHost === undefined) return unavailable('no pull request host is configured', 'unconfigured')
      host = this.props.getPrHost()
    } catch (error) {
      return unavailable(this.describe(error), 'unconfigured')
    }
    if (openIds.length === 0) return { prs: [], decisions: {}, prSignals: 'available', warnings: [] }

    try {
      const defaultBranch = await host.defaultBranch()
      const loaded = await new RepositoryMergePolicySource({ cwd: this.props.cwd, defaultBranch }).read()
      const prs = await host.pullRequestSignalsForTickets(openIds, { reviewer: loaded.policy.reviewer })

      return {
        prs,
        decisions: this.decide(loaded.policy, prs),
        prSignals: 'available',
        warnings: loaded.warning === null ? [] : [loaded.warning],
      }
    } catch (error) {
      return unavailable(this.describe(error), 'failed')
    }
  }

  private decide(policy: MergePolicy, prs: PullRequestSignals[]): Record<number, MergeDecision> {
    const evaluator = new MergePolicyEvaluator()
    const decisions: Record<number, MergeDecision> = {}
    for (const pr of prs) {
      if (pr.state === 'open') decisions[pr.number] = evaluator.evaluate(policy, pr)
    }
    return decisions
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
  }
}
