import type { MergeBlocker, MergeBlockerCode, MergeDecision } from '../../pr/merge-policy/merge-policy.schema.js'
import type { PullRequestSignals } from '../../pr/pull-request-host/pull-request-signals.schema.js'
import { TicketStatusClassifier, type TicketStatusClassifierProps } from '../ticket-status/ticket-status-classifier.js'
import type { DependencyPlan } from '../dependency-planner/dependency-planner.js'
import type { MissionRun } from '../mission-run/mission-run.schema.js'
import { MergeDecisionKey } from './merge-decision-key.js'
import { MissionNextItemSelector } from './mission-next-items.js'
import { missionMaxTicketsInFlightDefault } from './mission-in-flight-default.js'
import {
  missionSnapshotSchema,
  missionBucketLimit,
  missionCycleLimit,
  missionCrossEpicEdgeSchema,
  missionBuckets,
  type MissionRunView,
  missionDetailLimit,
  missionReasonLimit,
  missionJustificationLength,
  missionTitleLimit,
  missionWarningLength,
  missionWarningLimit,
  missionWaveLimit,
  type MissionAction,
  type MissionItem,
  type MissionRepository,
  type MissionSnapshot,
  missionRepositoryLimit,
} from '@good-ground-collective/agentic-communication-standards'

type MissionBucket = (typeof missionBuckets)[number]
type MissionReason = MissionItem['reasons'][number]
type CrossEpicEdge = MissionSnapshot['crossEpicEdges'][number]

export interface MissionTicket {
  id: string
  title: string
  /** The tracker's own status string; the classifier normalizes it. */
  status: string
  epicId: string
  /** Repository (`owner/repo`) the ticket's work belongs in; null when unset or malformed. */
  repository: string | null
  /** Ids this ticket is blocked by, in or out of the scope. */
  blockedBy: string[]
  /** Where the ticket's work lives once resolved: its own repository, else config `repo` when the mission is not mixed. Null when unresolved. */
  resolvedRepository: string | null
  /** Only set on open tickets. */
  repositoryProblem: MissionRepositoryProblem | null
  /** Empty when the ticket is done or unresolved; more than one entry only with `ambiguous-clone`. */
  clonePaths: string[]
  /** Why the clone locator would not trust its only candidate; null when it gave no reason. */
  cloneReason: string | null
  /** Status names of any `status:` labels the ticket still carries; a closed ticket with a non-done one needs its label fixed. */
  statusLabels?: string[]
}

export interface MissionEpic {
  id: string
  title: string
  /** The tracker's own status string; the classifier normalizes it. */
  status: string
}

export type MissionRepositoryProblem = 'unset' | 'no-clone' | 'ambiguous-clone'

/** Signals of a pull request tagged with the repository it was read from; null for a mission with no repository. */
export type MissionPullRequest = PullRequestSignals & { repository: string | null }

/** Whether pull request signals were read for this mission. */
export type PullRequestSignalsState = 'available' | 'unconfigured' | 'failed'

export interface MissionClassifierInput {
  scope: { kind: 'epic' | 'initiative'; id: string; title: string }
  /** Epic ids in the order the mission works them. */
  epicOrder: string[]
  plan: Pick<DependencyPlan, 'waves'> & { crossEpicEdges: CrossEpicEdge[]; warnings: string[] }
  tickets: MissionTicket[]
  /** The epics of the scope; an open one whose tickets are all done is reported for closing. */
  epics?: MissionEpic[]
  /** Status of every blocker outside the scope; a blocker missing here counts as open. */
  externalBlockerStatus: Record<string, 'done' | 'open'>
  prs: MissionPullRequest[]
  /** Merge decision per repository and pull request number, keyed by `MergeDecisionKey`. */
  decisions: Record<string, MergeDecision>
  /**
   * `failed` when the host was configured but its read failed, so no ticket is judged by a missing PR;
   * `unconfigured` when there is no host, so open tickets wait but `todo` ones may still start. Defaults to `available`.
   * Per repository here; `prSignals` covers tickets that resolved to no repository.
   */
  prSignalsByRepository?: Record<string, PullRequestSignalsState>
  prSignals?: PullRequestSignalsState
  /** Where each repository's signals and policy were read from. */
  repositories?: MissionRepository[]
  /** The stored go-ahead and settled items of this mission in this checkout, when one was started. */
  run?: MissionRun | null
  /** Most tickets in flight at once, building and in review together; defaults to 3. */
  maxTicketsInFlight?: number | undefined
}

const remediableCodes: ReadonlySet<MergeBlockerCode> = new Set([
  'unresolved-threads',
  'verdict-not-approved',
  'conflicting',
  'behind',
  'checks-failed',
  'draft',
])

/** Codes neither an agent nor waiting clears, so a person decides even though the policy marks them agent-cleared. */
const humanCodes: ReadonlySet<MergeBlockerCode> = new Set(['checks-truncated'])

const bucketOf: Record<Exclude<MissionAction, 'none'>, MissionBucket> = {
  start: 'startable',
  merge: 'mergeable',
  remediate: 'inFlight',
  close: 'inFlight',
  wait: 'inFlight',
  human: 'awaitingHuman',
}

/**
 * Puts every ticket of a mission in exactly one bucket with one action and coded reasons.
 * Pure: it reads only its input, so a hook and an orchestrator that share it always agree.
 */
export class MissionClassifier {
  private readonly statuses: TicketStatusClassifier

  constructor(props: TicketStatusClassifierProps = {}) {
    this.statuses = new TicketStatusClassifier(props)
  }

  classify(input: MissionClassifierInput): MissionSnapshot {
    const warnings: string[] = []
    const statusOf = new Map(input.tickets.map((ticket) => [ticket.id, this.statuses.classify(ticket.status)]))
    const inScope = new Set(input.tickets.map((ticket) => ticket.id))
    const isOpen = (id: string): boolean => statusOf.get(id) !== 'done'
    const openIds = input.tickets.filter((ticket) => isOpen(ticket.id)).map((ticket) => ticket.id)

    const waveOf = new Map<string, number>()
    input.plan.waves.forEach((wave, index) => wave.forEach((planned) => waveOf.set(planned.id, index)))
    const cycleWave = input.plan.waves.length

    const subset = input.run?.goAhead.subset ?? null
    const epicInFlight = this.epicInFlight(input, statusOf, subset === null ? null : new Set(subset))
    const cycles = this.cycles(input.tickets, new Set(openIds))
    const items: MissionItem[] = input.tickets.map((ticket) => {
      const status = statusOf.get(ticket.id) ?? 'todo'
      const wave = status === 'done' ? 0 : Math.min(waveOf.get(ticket.id) ?? cycleWave, missionWaveLimit)
      const pr = this.pickPullRequest(ticket, input.prs, warnings)
      const { action, reasons } = this.decide({ ticket, status, wave, pr, input, inScope, isOpen, epicInFlight })
      return {
        ticket: { id: ticket.id, title: this.fit(ticket.title, missionTitleLimit, ticket.id), status, epicId: ticket.epicId, repository: ticket.repository },
        wave,
        repository: ticket.resolvedRepository,
        clonePath: ticket.repositoryProblem === null && ticket.clonePaths.length === 1 ? (ticket.clonePaths[0] ?? null) : null,
        action,
        pr:
          pr === null
            ? null
            : { number: pr.number, url: pr.url, state: pr.state, isDraft: pr.isDraft, headSha: pr.headSha, baseRefName: pr.baseRefName },
        reasons: reasons.slice(0, missionReasonLimit).map((reason) => ({ code: reason.code, detail: this.fit(reason.detail, missionDetailLimit, reason.code) })),
        excludedBy: null,
      }
    })

    items.push(...this.completedEpicItems(input))

    this.applyWorkInProgressCap(items, input.maxTicketsInFlight ?? missionMaxTicketsInFlightDefault, subset === null ? null : new Set(subset), input.run ?? null)

    const run = this.runView(input.run ?? null, items)
    const held = new Set((run?.settled ?? []).filter((entry) => entry.holds).map((entry) => entry.ticket))
    for (const item of items) {
      if (held.has(item.ticket.id)) item.excludedBy = 'settled'
      else if (subset !== null && !this.subsetCovers(subset, item, input.tickets)) item.excludedBy = 'subset'
    }

    items.sort((a, b) => a.wave - b.wave || this.compareIds(a.ticket.id, b.ticket.id))

    const grouped: Record<MissionBucket, MissionItem[]> = { startable: [], inFlight: [], mergeable: [], awaitingHuman: [], blocked: [], done: [] }
    for (const item of items) grouped[this.bucketFor(item)].push(item)

    const next = [...new Set(new MissionNextItemSelector().select(grouped).map((item) => item.action))].sort()

    for (const name of missionBuckets) {
      if (grouped[name].length > missionBucketLimit) {
        warnings.push(`bucket ${name} has ${grouped[name].length} tickets; only ${missionBucketLimit} are listed, counted items first`)
        grouped[name] = this.truncate(grouped[name])
      }
    }

    const validEdges = input.plan.crossEpicEdges.filter((edge) => missionCrossEpicEdgeSchema.safeParse({ ...edge, justification: null }).success)
    if (validEdges.length < input.plan.crossEpicEdges.length) {
      warnings.push(`${input.plan.crossEpicEdges.length - validEdges.length} cross-epic edges have an empty or over-long id and are not listed`)
    }
    const edges = validEdges.slice(0, missionBucketLimit).map((edge) => ({ ...edge, justification: edge.justification === null ? null : edge.justification.slice(0, missionJustificationLength) }))
    if (validEdges.length > edges.length) warnings.push(`${validEdges.length} cross-epic edges found; only the first ${missionBucketLimit} are listed`)
    const limitedCycles = cycles.slice(0, missionCycleLimit).map((cycle) => {
      if (cycle.length > missionBucketLimit) warnings.push(`a dependency cycle has ${cycle.length} tickets; only the first ${missionBucketLimit} are listed`)
      return cycle.slice(0, missionBucketLimit)
    })
    if (cycles.length > limitedCycles.length) warnings.push(`${cycles.length} dependency cycles found; only the first ${missionCycleLimit} are listed`)

    return missionSnapshotSchema.parse({
      v: 1,
      scope: { kind: input.scope.kind, id: input.scope.id, title: this.fit(input.scope.title, missionTitleLimit, input.scope.id) },
      epicInFlight,
      complete: items.every((item) => (item.action === 'close' ? item.excludedBy !== null : item.ticket.status === 'done')),
      next,
      counts: {
        startable: grouped.startable.length,
        inFlight: grouped.inFlight.length,
        mergeable: grouped.mergeable.length,
        awaitingHuman: grouped.awaitingHuman.length,
        blocked: grouped.blocked.length,
        done: grouped.done.length,
      },
      ...grouped,
      cycles: limitedCycles,
      crossEpicEdges: edges,
      repositories: this.limitRepositories(input.repositories ?? [], warnings),
      warnings: this.limitWarnings([...warnings, ...input.plan.warnings]),
      run,
    })
  }

  /** An open epic whose tickets are all done is ready to close; each gets a `close` item with the epic as its subject. */
  private completedEpicItems(input: MissionClassifierInput): MissionItem[] {
    return (input.epics ?? [])
      .filter((epic) => {
        const tickets = input.tickets.filter((ticket) => ticket.epicId === epic.id)
        return this.statuses.classify(epic.status) !== 'done' && tickets.length > 0 && tickets.every((ticket) => this.statuses.classify(ticket.status) === 'done')
      })
      .map((epic) => ({
        ticket: { id: epic.id, title: this.fit(epic.title, missionTitleLimit, epic.id), status: this.statuses.classify(epic.status), epicId: epic.id, repository: null },
        wave: 0,
        repository: null,
        clonePath: null,
        action: 'close',
        pr: null,
        reasons: [{ code: 'epic-complete', detail: `every ticket of epic ${epic.id} is done; the epic is still open` }],
        excludedBy: null,
      }))
  }

  /** An epic item is covered by a subset when any of its tickets is, so a subset mission can still close its epic. */
  private subsetCovers(subset: string[], item: MissionItem, tickets: MissionTicket[]): boolean {
    if (subset.includes(item.ticket.id)) return true
    const isEpicItem = item.reasons.some((reason) => reason.code === 'epic-complete')
    return isEpicItem && tickets.some((ticket) => ticket.epicId === item.ticket.id && subset.includes(ticket.id))
  }

  /**
   * Keeps the bucket limit in the bucket's own order, preferring the items `next` counts, then other
   * items `next` does not exclude, then excluded ones, so a truncated bucket never hides work `next` names.
   */
  private truncate(bucket: MissionItem[]): MissionItem[] {
    const counted = new Set(new MissionNextItemSelector().select({ mergeable: bucket, inFlight: [], startable: [] }))
    const rank = (item: MissionItem): number => (counted.has(item) ? 0 : item.excludedBy === null ? 1 : 2)
    const preferred = [0, 1, 2].flatMap((level) => bucket.filter((item) => rank(item) === level))
    const kept = new Set(preferred.slice(0, missionBucketLimit))
    return bucket.filter((item) => kept.has(item))
  }

  /**
   * Keeps at most `cap` tickets in flight: a ticket of this repository is in flight when it is open and has an open pull request,
   * or is in progress or in review without one. Tickets of other repositories never use a slot. Startable tickets beyond the free slots stop with `wip-limit`,
   * the earliest wave and id first, subset tickets before the rest, and starts a settled entry would hold last.
   */
  private applyWorkInProgressCap(items: MissionItem[], cap: number, subset: Set<string> | null, storedRun: MissionRun | null): void {
    const inFlight = items.filter((item) => {
      if (item.ticket.status === 'done' || item.action === 'close' || this.isForeign(item.ticket.id)) return false
      if (item.pr !== null) return item.pr.state === 'open'
      return item.ticket.status === 'in-progress' || item.ticket.status === 'in-review'
    }).length

    const slots = Math.max(0, cap - inFlight)
    const settledStarts = new Set((storedRun?.settled ?? []).filter((entry) => entry.action === 'start' && entry.headSha === null).map((entry) => entry.ticket))
    const rank = (item: MissionItem): number => {
      if (settledStarts.has(item.ticket.id)) return 2
      return subset === null || subset.has(item.ticket.id) ? 0 : 1
    }
    const starts = items
      .filter((item) => item.action === 'start')
      .sort((a, b) => rank(a) - rank(b) || a.wave - b.wave || this.compareIds(a.ticket.id, b.ticket.id))

    for (const item of starts.slice(slots)) {
      item.action = 'none'
      item.reasons = [{ code: 'wip-limit', detail: `${inFlight} tickets in flight; maxTicketsInFlight is ${cap}` }]
    }
  }

  /** A settled item holds while its ticket reports the action and pull request head it was settled at. */
  private runView(run: MissionRun | null, items: MissionItem[]): MissionRunView | null {
    if (run === null) return null
    const byTicket = new Map(items.map((item) => [item.ticket.id, item]))
    return {
      goAhead: run.goAhead,
      settled: run.settled.map((entry) => {
        const item = byTicket.get(entry.ticket)
        const holds = item !== undefined && item.action === entry.action && (item.pr?.headSha ?? null) === entry.headSha
        return { ...entry, holds }
      }),
    }
  }

  private decide(context: {
    ticket: MissionTicket
    status: MissionItem['ticket']['status']
    wave: number
    pr: MissionPullRequest | null
    input: MissionClassifierInput
    inScope: Set<string>
    isOpen: (id: string) => boolean
    epicInFlight: string | null
  }): { action: MissionAction; reasons: MissionReason[] } {
    const { ticket, status, wave, pr, input } = context
    if (status === 'done') {
      const leftover = (ticket.statusLabels ?? []).find((label) => this.statuses.classify(label) !== 'done')
      if (leftover === undefined) return { action: 'none', reasons: [{ code: 'ticket-done', detail: 'ticket is done' }] }
      return { action: 'close', reasons: [{ code: 'closed-with-stale-status', detail: `ticket is closed but still carries status "${leftover}"` }] }
    }

    if (ticket.repositoryProblem !== null) return { action: 'human', reasons: [this.repositoryReason(ticket)] }

    const signals = this.signalsState(ticket, input)
    const unstartedWithoutPr = status === 'todo' && pr === null
    if (this.isForeign(ticket.id) && !(unstartedWithoutPr && signals !== 'failed')) {
      return { action: 'none', reasons: [{ code: 'other-repository', detail: `ticket ${ticket.id} lives in another repository, so this checkout cannot act on it` }] }
    }

    const signalsMissing = signals !== 'available'
    if (unstartedWithoutPr && signals === 'failed') {
      return { action: 'wait', reasons: [{ code: 'merge-state-unknown', detail: 'pull request signals could not be read, so an existing pull request cannot be ruled out' }] }
    }
    if (unstartedWithoutPr) {
      const reasons: MissionReason[] = []
      const external = ticket.blockedBy.filter((id) => !context.inScope.has(id) && input.externalBlockerStatus[id] !== 'done')
      if (external.length > 0) reasons.push({ code: 'external-blocker', detail: `open blocker outside the mission: ${external.join(', ')}` })
      const internal = ticket.blockedBy.filter((id) => context.inScope.has(id) && context.isOpen(id))
      if (internal.length > 0) reasons.push({ code: 'waiting-on-blocker', detail: `waiting on open ticket(s): ${internal.join(', ')}` })
      else if (wave > 0) reasons.push({ code: 'waiting-on-blocker', detail: 'waiting on a ticket that is itself blocked or in a dependency cycle' })
      if (wave === 0 && context.epicInFlight !== null && context.epicInFlight !== ticket.epicId) {
        reasons.push({ code: 'epic-not-in-flight', detail: `epic ${ticket.epicId} is not the epic in flight (${context.epicInFlight})` })
      }
      if (this.isForeign(ticket.id)) {
        reasons.push({ code: 'other-repository', detail: `ticket ${ticket.id} lives in another repository, so it cannot be started from this checkout` })
      }
      if (reasons.length === 0) return { action: 'start', reasons: [{ code: 'ready-to-start', detail: 'wave 0, no open blocker, epic is in flight' }] }
      return { action: 'none', reasons }
    }

    if (pr === null) {
      if (signalsMissing) return { action: 'wait', reasons: [{ code: 'merge-state-unknown', detail: 'pull request signals were unavailable' }] }
      if (status === 'in-review') return { action: 'human', reasons: [{ code: 'in-review-without-pr', detail: 'ticket is in review but no pull request matches it' }] }
      return { action: 'wait', reasons: [{ code: 'no-open-pr', detail: 'ticket is in progress and has no open pull request' }] }
    }
    if (pr.state === 'merged') return { action: 'close', reasons: [{ code: 'merged-pending-close', detail: `pull request #${pr.number} is merged; ticket is still open` }] }

    const decision = input.decisions[MergeDecisionKey.of(ticket.resolvedRepository, pr.number)]
    if (decision === undefined) return { action: 'wait', reasons: [{ code: 'merge-state-unknown', detail: `no merge decision supplied for #${pr.number}` }] }
    if (decision.status === 'ready') return { action: 'merge', reasons: [{ code: 'policy-ready', detail: `#${pr.number} is ready to merge at ${decision.headSha}` }] }

    const reasons: MissionReason[] = decision.reasons.map((reason) => ({ code: reason.code, detail: reason.detail }))
    return { action: this.actionFor(decision.reasons), reasons }
  }

  /** Any human-cleared reason means a person decides; else any fixable reason means remediate; else waiting will clear it. */
  private actionFor(reasons: MergeBlocker[]): MissionAction {
    if (reasons.some((reason) => reason.clearedBy === 'human' || humanCodes.has(reason.code))) return 'human'
    const fixable = reasons.some(
      (reason) => remediableCodes.has(reason.code) && (reason.code !== 'verdict-not-approved' || reason.detail.includes('CHANGES_NEEDED')),
    )
    return fixable ? 'remediate' : 'wait'
  }

  private signalsState(ticket: MissionTicket, input: MissionClassifierInput): PullRequestSignalsState {
    if (ticket.resolvedRepository === null) return input.prSignals ?? 'available'
    return input.prSignalsByRepository?.[ticket.resolvedRepository] ?? 'available'
  }

  private repositoryReason(ticket: MissionTicket): MissionReason {
    const repository = ticket.resolvedRepository ?? ticket.repository ?? 'unknown'
    if (ticket.repositoryProblem === 'unset') {
      return { code: 'repository-unset', detail: 'ticket names no repository, and other tickets in the mission name different repositories' }
    }
    if (ticket.repositoryProblem === 'no-clone') return { code: 'repository-no-clone', detail: `no local clone of ${repository} was found` }
    const reason = ticket.cloneReason === null ? '' : ` (${ticket.cloneReason})`
    return { code: 'repository-ambiguous-clone', detail: `${repository} has no single local clone: ${ticket.clonePaths.join(', ')}${reason}` }
  }

  /** An open pull request beats a merged one, then the highest number wins; closed ones never count. Only a pull request from the ticket's own repository matches. */
  private pickPullRequest(ticket: MissionTicket, prs: MissionPullRequest[], warnings: string[]): MissionPullRequest | null {
    const ticketId = ticket.id
    const matches = prs.filter((pr) => pr.ticket === ticketId && pr.repository === ticket.resolvedRepository && pr.state !== 'closed')
    const best = [...matches].sort((a, b) => Number(b.state === 'open') - Number(a.state === 'open') || b.number - a.number)[0]
    if (best === undefined) return null
    if (matches.length > 1) warnings.push(`ticket ${ticketId} matches ${matches.length} pull requests; using #${best.number}`)
    return best
  }

  /**
   * The earliest epic with a started-but-open ticket, else the first epic with an open ticket. A started
   * ticket counts wherever it is; with a subset, only a subset ticket can open a new epic. Tickets in
   * another repository never decide it, since this checkout cannot work on them.
   */
  private epicInFlight(input: MissionClassifierInput, statusOf: Map<string, string>, subset: Set<string> | null): string | null {
    const order = [...input.epicOrder]
    for (const epic of [...new Set(input.tickets.map((ticket) => ticket.epicId))].sort((a, b) => this.compareIds(a, b))) {
      if (!order.includes(epic)) order.push(epic)
    }
    const open = (epic: string, started: boolean): boolean =>
      input.tickets.some((ticket) => {
        const status = statusOf.get(ticket.id)
        if (ticket.epicId !== epic || this.isForeign(ticket.id)) return false
        if (started) return status === 'in-progress' || status === 'in-review'
        return status !== 'done' && (subset === null || subset.has(ticket.id))
      })
    const anyOpen = (epic: string): boolean => input.tickets.some((ticket) => ticket.epicId === epic && !this.isForeign(ticket.id) && statusOf.get(ticket.id) !== 'done')
    return order.find((epic) => open(epic, true)) ?? order.find((epic) => open(epic, false)) ?? order.find(anyOpen) ?? null
  }

  /** Tarjan's strongly connected components over blocked-by edges among open tickets; keeps real cycles only. */
  private cycles(tickets: MissionTicket[], open: Set<string>): string[][] {
    const edges = new Map(tickets.filter((ticket) => open.has(ticket.id)).map((ticket) => [ticket.id, ticket.blockedBy.filter((id) => open.has(id))]))
    const index = new Map<string, number>()
    const low = new Map<string, number>()
    const stack: string[] = []
    const onStack = new Set<string>()
    const found: string[][] = []
    let counter = 0

    const visit = (id: string): void => {
      index.set(id, counter)
      low.set(id, counter)
      counter += 1
      stack.push(id)
      onStack.add(id)
      for (const next of edges.get(id) ?? []) {
        if (!index.has(next)) {
          visit(next)
          low.set(id, Math.min(low.get(id) ?? 0, low.get(next) ?? 0))
        } else if (onStack.has(next)) {
          low.set(id, Math.min(low.get(id) ?? 0, index.get(next) ?? 0))
        }
      }
      if (low.get(id) !== index.get(id)) return
      const component: string[] = []
      let member: string | undefined
      do {
        member = stack.pop()
        if (member === undefined) break
        onStack.delete(member)
        component.push(member)
      } while (member !== id)
      const selfLoop = component.length === 1 && (edges.get(id) ?? []).includes(id)
      if (component.length > 1 || selfLoop) found.push(component.sort((a, b) => this.compareIds(a, b)))
    }

    for (const id of edges.keys()) if (!index.has(id)) visit(id)
    return found.sort((a, b) => this.compareIds(a[0] ?? '', b[0] ?? ''))
  }

  /** A qualified id (`owner/repo#n`) names a ticket that lives in another repository. */
  private isForeign(id: string): boolean {
    return id.includes('/')
  }

  private bucketFor(item: MissionItem): MissionBucket {
    if (item.action !== 'none') return bucketOf[item.action]
    return item.ticket.status === 'done' ? 'done' : 'blocked'
  }

  /** Numeric when both ids are all digits, else lexical, so Jira keys sort stably. */
  private compareIds(a: string, b: string): number {
    if (/^\d+$/.test(a) && /^\d+$/.test(b)) return Number(a) - Number(b) || (a < b ? -1 : a > b ? 1 : 0)
    return a < b ? -1 : a > b ? 1 : 0
  }

  private fit(text: string, max: number, fallback: string): string {
    const trimmed = text.trim() === '' ? fallback : text
    return trimmed.length <= max ? trimmed : `${trimmed.slice(0, max - 1)}…`
  }

  private limitRepositories(repositories: MissionRepository[], warnings: string[]): MissionRepository[] {
    if (repositories.length > missionRepositoryLimit) warnings.push(`${repositories.length} repositories found; only the first ${missionRepositoryLimit} are listed`)
    return repositories.slice(0, missionRepositoryLimit).map((entry) => ({ ...entry, warning: entry.warning === null ? null : this.fit(entry.warning, missionWarningLength, entry.repository) }))
  }

  private limitWarnings(warnings: string[]): string[] {
    const fitted = warnings.map((warning) => this.fit(warning, missionWarningLength, 'warning'))
    if (fitted.length <= missionWarningLimit) return fitted
    return [...fitted.slice(0, missionWarningLimit - 1), `${fitted.length - missionWarningLimit + 1} more warnings omitted`]
  }
}
