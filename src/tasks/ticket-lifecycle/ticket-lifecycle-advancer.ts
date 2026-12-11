import { z } from 'zod'
import type { TaskTracker } from '../task-tracker/task-tracker.js'
import { TicketStatusClassifier, type TicketLifecycleStage } from '../ticket-status/ticket-status-classifier.js'
import type { TicketAdvanceResult, TicketLifecycleEvent } from './ticket-lifecycle.schema.js'

const propsSchema = z.object({
  tracker: z.custom<Pick<TaskTracker, 'getTicketStatus' | 'transitionTicket' | 'listTransitions'>>(
    (value) => typeof value === 'object' && value !== null,
  ),
  inProgressStatus: z.string().min(1).optional(),
  inReviewStatus: z.string().min(1).optional(),
  verificationStatus: z.string().min(1).optional(),
  doneStatus: z.string().min(1).optional(),
})

export type TrackerTicketLifecycleAdvancerProps = z.input<typeof propsSchema>

type Stage = Exclude<TicketLifecycleStage, 'todo'>
type Step = { stage: Stage; status: string | undefined }

const rank: Record<TicketLifecycleStage, number> = { todo: 0, 'in-progress': 1, 'in-review': 2, verification: 3, done: 4 }
const maxMoves = 3

/** Moves a ticket forward on a lifecycle event and reports what happened; never throws for tracker failures. */
export interface TicketLifecycleAdvancer {
  advance(id: string, event: TicketLifecycleEvent): Promise<TicketAdvanceResult>
}

/**
 * Moves a ticket forward to where a lifecycle event says it belongs, never backward.
 * It re-reads the status before every move, refuses to move from a status it does not
 * recognize, and re-checks it just before writing, which narrows but does not close the window for
 * two events racing on one ticket. It jumps straight to the target when the workflow offers it, and otherwise steps
 * through the configured statuses in between. A merge never moves a ticket out of
 * verification. Tracker failures come back as a `failed` result rather than an exception,
 * so the command that raised the event still succeeds.
 */
export class TrackerTicketLifecycleAdvancer implements TicketLifecycleAdvancer {
  private readonly props: z.output<typeof propsSchema>
  private readonly statuses: TicketStatusClassifier

  constructor(props: TrackerTicketLifecycleAdvancerProps) {
    this.props = propsSchema.parse(props)
    this.statuses = new TicketStatusClassifier({
      inProgressStatus: this.props.inProgressStatus,
      inReviewStatus: this.props.inReviewStatus,
      verificationStatus: this.props.verificationStatus,
      doneStatus: this.props.doneStatus,
    })
  }

  async advance(id: string, event: TicketLifecycleEvent): Promise<TicketAdvanceResult> {
    const moved: string[] = []
    let from: string | null = null
    const result = (outcome: TicketAdvanceResult['outcome'], reason: string | null): TicketAdvanceResult => ({
      id,
      event,
      outcome: outcome === 'unchanged' && moved.length > 0 ? 'moved' : outcome,
      from,
      moved,
      reason,
    })

    const target = this.targetStep(event)
    const floor = Math.min(rank[target.stage], rank.verification)
    if (target.stage !== 'done' && target.status === undefined) return result('failed', `${this.configKey(target.stage)} is not configured`)

    for (let attempt = 0; attempt <= maxMoves; attempt += 1) {
      let status: string
      try {
        status = await this.props.tracker.getTicketStatus(id)
      } catch (error) {
        return result('failed', `could not read the ticket's status: ${TrackerTicketLifecycleAdvancer.describe(error)}`)
      }
      from ??= status
      if (!this.statuses.isRecognized(status)) return result('failed', `status "${status}" is not one flight-rules knows, so it will not guess where the ticket belongs; move it by hand`)
      const current = rank[this.statuses.stage(status)]
      if (current >= floor) return result('unchanged', moved.length > 0 ? null : `already at or past ${current >= rank.verification ? 'verification' : target.stage}`)
      if (attempt === maxMoves) break

      let available: string[]
      try {
        available = await this.props.tracker.listTransitions(id)
      } catch (error) {
        return result('failed', `could not list transitions: ${TrackerTicketLifecycleAdvancer.describe(error)}`)
      }
      const next = this.nextStatus(target, current, available)
      if (next === undefined) return result('failed', `no transition from "${status}" reaches ${target.stage} (available: ${available.join(', ') || 'none'})`)
      try {
        const latest = await this.props.tracker.getTicketStatus(id)
        if (latest !== status) continue
        await this.props.tracker.transitionTicket(id, next)
      } catch (error) {
        return result('failed', `could not move to "${next}": ${TrackerTicketLifecycleAdvancer.describe(error)}`)
      }
      moved.push(next)
    }
    return result('failed', `still short of ${target.stage} after ${maxMoves} moves`)
  }

  /** The target when the workflow offers it, else the furthest configured status in between that it offers, else the configured target to try directly. */
  private nextStatus(target: Step, current: number, available: string[]): string | undefined {
    const offered = (status: string | undefined): string | undefined =>
      status === undefined ? undefined : available.find((candidate) => this.statuses.normalize(candidate) === this.statuses.normalize(status))
    const targetStatus = target.status ?? this.props.doneStatus ?? available.find((status) => this.statuses.stage(status) === 'done')
    const direct = offered(targetStatus)
    if (direct !== undefined) return direct
    const between: Step[] = [
      { stage: 'in-progress', status: this.props.inProgressStatus },
      { stage: 'in-review', status: this.props.inReviewStatus },
    ]
    const intermediate = between
      .filter((step) => rank[step.stage] > current && rank[step.stage] < rank[target.stage])
      .map((step) => offered(step.status))
      .filter((status) => status !== undefined)
      .pop()
    return intermediate ?? targetStatus
  }

  private targetStep(event: TicketLifecycleEvent): Step {
    if (event === 'started') return { stage: 'in-progress', status: this.props.inProgressStatus }
    if (event === 'pr-opened') return { stage: 'in-review', status: this.props.inReviewStatus }
    return this.props.verificationStatus === undefined
      ? { stage: 'done', status: this.props.doneStatus }
      : { stage: 'verification', status: this.props.verificationStatus }
  }

  private configKey(stage: Stage): string {
    if (stage === 'in-progress') return 'inProgressStatus'
    if (stage === 'in-review') return 'inReviewStatus'
    return 'verificationStatus'
  }


  static fromConfig(
    tracker: TrackerTicketLifecycleAdvancerProps['tracker'],
    config: { inProgressStatus?: string | undefined; inReviewStatus?: string | undefined; verificationStatus?: string | undefined; doneStatus?: string | undefined },
  ): TrackerTicketLifecycleAdvancer {
    return new TrackerTicketLifecycleAdvancer({
      tracker,
      inProgressStatus: config.inProgressStatus,
      inReviewStatus: config.inReviewStatus,
      verificationStatus: config.verificationStatus,
      doneStatus: config.doneStatus,
    })
  }

  /** The failed result for an advancer that threw, so callers that guard a call build it the same way. */
  static failed(id: string, event: TicketLifecycleEvent, error: unknown): TicketAdvanceResult {
    return { id, event, outcome: 'failed', from: null, moved: [], reason: TrackerTicketLifecycleAdvancer.describe(error) }
  }

  private static describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
  }
}
