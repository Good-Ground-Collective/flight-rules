import { z } from 'zod'
import type { CloneLocator } from '../../git/clone-locator/clone-locator.js'
import { RepositoryMergePolicySource, type MergePolicySource } from '../../pr/merge-policy/repository-merge-policy-source.js'
import type { PullRequestHost } from '../../pr/pull-request-host/pull-request-host.js'
import type { TaskTracker } from '../task-tracker/task-tracker.js'
import type { MissionRun } from '../mission-run/mission-run.schema.js'
import { TicketStatusClassifier } from '../ticket-status/ticket-status-classifier.js'
import { MissionClassifier, type MissionClassifierInput, type MissionEpic, type MissionTicket, type PullRequestSignalsState } from './mission-classifier.js'
import { MissionRepositoryResolver, type MissionScopeTicket, type ResolvedMission, type ResolvedRepository } from './mission-repository-resolver.js'
import type { MissionRepository, MissionSnapshot } from '@good-ground-collective/agentic-communication-standards'
import { RepositoryPullRequestReader, type RepositoryReadRequest, type RepositoryReadout } from './repository-pull-request-reader.js'

const PropsSchema = z.object({
  getTracker: z.custom<() => TaskTracker>((value) => typeof value === 'function'),
  getPrHost: z.custom<() => PullRequestHost>((value) => typeof value === 'function').optional(),
  getPrHostFor: z
    .custom<(repository: string) => PullRequestHost>((value) => typeof value === 'function')
    .optional()
    .describe('A pull request host for one `owner/repo`; without it only the configured `repo` and tickets with no repository are read, through `getPrHost`.'),
  getCloneLocator: z.custom<() => CloneLocator>((value) => typeof value === 'function').optional(),
  getMergePolicySource: z
    .custom<(cwd: string, defaultBranch: string) => MergePolicySource>((value) => typeof value === 'function')
    .default(() => (cwd: string, defaultBranch: string) => new RepositoryMergePolicySource({ cwd, defaultBranch })),
  getConfig: z
    .custom<
      () => {
        repo?: string | undefined
        inProgressStatus?: string | undefined
        inReviewStatus?: string | undefined
        verificationStatus?: string | undefined
        doneStatus?: string | undefined
        maxTicketsInFlight?: number | undefined
      }
    >((value) => typeof value === 'function')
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
  tickets: MissionScopeTicket[]
  epics?: MissionEpic[]
  plan: MissionClassifierInput['plan']
  plannedWaves?: MissionClassifierInput['plannedWaves']
  /** The stored run for this scope in this checkout, if one was started. */
  run?: MissionRun | null
}

export interface MissionStatusReader {
  read(scope: MissionScope): Promise<MissionSnapshot>
}

/**
 * Gathers what the classifier cannot fetch itself: the status of blockers outside the mission and, for each
 * repository the open tickets belong to, its pull request signals and the merge policy read from its own clone's
 * default branch. Repositories are read concurrently. Missing pull request data never stops a status; it
 * degrades to a warning naming the repository and only that repository's tickets wait.
 */
export class TrackerMissionStatusReader implements MissionStatusReader {
  private readonly props: z.output<typeof PropsSchema>

  constructor(props: MissionStatusReaderProps) {
    this.props = PropsSchema.parse(props)
  }

  async read(scope: MissionScope): Promise<MissionSnapshot> {
    const config = this.props.getConfig?.() ?? {}
    const statuses = new TicketStatusClassifier(config)
    const isOpen = (ticket: MissionScopeTicket): boolean => statuses.classify(ticket.status) !== 'done'

    const externalBlockerStatus = await this.externalBlockerStatus(scope, statuses)
    const resolved = await new MissionRepositoryResolver({
      ...(config.repo === undefined ? {} : { repository: config.repo }),
      cwd: this.props.cwd,
      getOriginRepository: (cwd) => this.props.getMergePolicySource(cwd, 'HEAD').originRepository(),
      ...(this.props.getCloneLocator === undefined ? {} : { getCloneLocator: this.props.getCloneLocator }),
    }).resolve(scope.tickets, isOpen)
    const readouts = await this.readRepositories(config.repo, resolved.tickets.filter(isOpen), resolved)

    const classifier = new MissionClassifier(config)
    return classifier.classify({
      scope: { kind: scope.kind, id: scope.id, title: scope.title },
      epicOrder: scope.epicOrder,
      plan: {
        ...scope.plan,
        warnings: [...scope.plan.warnings, ...externalBlockerStatus.warnings, ...resolved.warnings, ...readouts.flatMap((readout) => readout.warnings)],
      },
      tickets: resolved.tickets,
      plannedWaves: scope.plannedWaves,
      epics: scope.epics ?? [],
      externalBlockerStatus: externalBlockerStatus.statuses,
      prs: readouts.flatMap((readout) => readout.prs),
      decisions: Object.assign({}, ...readouts.map((readout) => readout.decisions)),
      prSignalsByRepository: this.signalsByRepository(readouts),
      prSignals: readouts.find((readout) => readout.summary === null)?.state ?? 'available',
      repositories: this.summaries(resolved.repositories, readouts),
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

  private async readRepositories(
    configuredRepository: string | undefined,
    openTickets: MissionTicket[],
    resolved: ResolvedMission,
  ): Promise<RepositoryReadout[]> {
    const reader = new RepositoryPullRequestReader({
      ...(this.props.getPrHost === undefined ? {} : { getPrHost: this.props.getPrHost }),
      ...(this.props.getPrHostFor === undefined ? {} : { getPrHostFor: this.props.getPrHostFor }),
      getMergePolicySource: this.props.getMergePolicySource,
      ...(configuredRepository === undefined ? {} : { repository: configuredRepository }),
    })
    const unresolvedIds = openTickets.filter((ticket) => ticket.resolvedRepository === null && ticket.repositoryProblem === null).map((ticket) => ticket.id)
    const requests: RepositoryReadRequest[] = resolved.repositories
      .filter(({ location }) => location.status === 'found')
      .map(({ repository, location }) => ({
        repository,
        clonePath: location.paths[0] ?? this.props.cwd,
        ticketIds: openTickets.filter((ticket) => ticket.resolvedRepository === repository).map((ticket) => ticket.id),
      }))
    if (unresolvedIds.length > 0) requests.push({ repository: null, clonePath: this.props.cwd, ticketIds: unresolvedIds })

    return Promise.all(requests.map((request) => reader.read(request)))
  }

  private signalsByRepository(readouts: RepositoryReadout[]): Record<string, PullRequestSignalsState> {
    const states: Record<string, PullRequestSignalsState> = {}
    for (const readout of readouts) {
      if (readout.summary !== null) states[readout.summary.repository] = readout.state
    }
    return states
  }

  private summaries(repositories: ResolvedRepository[], readouts: RepositoryReadout[]): MissionRepository[] {
    const read = new Map(readouts.flatMap((readout) => (readout.summary === null ? [] : [[readout.summary.repository, readout.summary] as const])))
    return repositories.map(({ repository, location }) => {
      const summary = read.get(repository)
      if (summary !== undefined) return summary
      const reason = location.reason === undefined ? '' : ` (${location.reason})`
      const warning = location.status === 'missing' ? `no local clone of ${repository} was found` : `${repository} has no single local clone: ${location.paths.join(', ')}${reason}`
      return { repository, clonePath: null, signals: 'unread' as const, policyMode: null, warning }
    })
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
  }
}
