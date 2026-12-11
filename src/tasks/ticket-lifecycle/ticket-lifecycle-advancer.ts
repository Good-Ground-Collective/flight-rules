import { z } from 'zod'
import type { TaskTracker } from '../task-tracker/task-tracker.js'
import { TicketStatusClassifier, type TicketLifecycleStage } from '../ticket-status/ticket-status-classifier.js'

export const TicketLifecycleEventSchema = z.enum(['started', 'pr-opened', 'merged'])
export type TicketLifecycleEvent = z.infer<typeof TicketLifecycleEventSchema>

export const TicketAdvanceResultSchema = z.object({
  id: z.string(),
  event: TicketLifecycleEventSchema,
  outcome: z.enum(['moved', 'unchanged', 'failed']),
  from: z.string().nullable().describe('The status read before any move; null when it could not be read.'),
  moved: z.array(z.string()).describe('Statuses the ticket was moved through, in order.'),
  reason: z.string().nullable().describe('Why nothing moved, or why a move failed.'),
})
export type TicketAdvanceResult = z.infer<typeof TicketAdvanceResultSchema>

const propsSchema = z.object({
  tracker: z.custom<Pick<TaskTracker, 'getTicketStatus' | 'transitionTicket' | 'listTransitions'>>(
    (value) => typeof value === 'object' && value !== null,
  ),
  inProgressStatus: z.string().min(1).optional(),
  inReviewStatus: z.string().min(1).optional(),
  verificationStatus: z.string().min(1).optional(),
})

export type TicketLifecycleAdvancerProps = z.input<typeof propsSchema>

const rank: Record<TicketLifecycleStage, number> = { todo: 0, 'in-progress': 1, 'in-review': 2, verification: 3, done: 4 }
type Step = { stage: Exclude<TicketLifecycleStage, 'todo'>; status: string | undefined }

/**
 * Moves a ticket forward to where a lifecycle event says it belongs, never backward.
 * A merge never moves a ticket out of verification: only a person or verify-ticket's caller finishes that.
 * Steps through each configured status between the current one and the target, because
 * gated workflows refuse to skip a column. Tracker failures come back as a `failed` result
 * rather than an exception, so the command that raised the event still succeeds.
 */
export class TicketLifecycleAdvancer {
  private readonly props: z.output<typeof propsSchema>
  private readonly statuses: TicketStatusClassifier

  constructor(props: TicketLifecycleAdvancerProps) {
    this.props = propsSchema.parse(props)
    this.statuses = new TicketStatusClassifier({
      inProgressStatus: this.props.inProgressStatus,
      inReviewStatus: this.props.inReviewStatus,
      verificationStatus: this.props.verificationStatus,
    })
  }

  async advance(id: string, event: TicketLifecycleEvent): Promise<TicketAdvanceResult> {
    const result = (outcome: TicketAdvanceResult['outcome'], from: string | null, moved: string[], reason: string | null): TicketAdvanceResult => ({
      id,
      event,
      outcome,
      from,
      moved,
      reason,
    })

    let from: string
    try {
      from = await this.props.tracker.getTicketStatus(id)
    } catch (error) {
      return result('failed', null, [], `could not read the ticket's status: ${this.describe(error)}`)
    }

    const steps = this.stepsFor(event)
    const target = steps[steps.length - 1]
    const current = rank[this.statuses.stage(from)]
    if (target !== undefined && current >= Math.min(rank[target.stage], rank.verification)) {
      return result('unchanged', from, [], `already at or past ${target.stage === 'done' && current < rank.done ? 'verification' : target.stage}`)
    }

    const pending = steps.filter((step) => rank[step.stage] > current)
    const moved: string[] = []
    for (const step of pending) {
      const isTarget = step === target
      let status = step.status
      if (status === undefined && step.stage === 'done') {
        try {
          status = await this.doneStatus(id)
        } catch (error) {
          return result('failed', from, moved, `could not list transitions: ${this.describe(error)}`)
        }
        if (status === undefined) return result('failed', from, moved, 'no transition reaches a done status')
      }
      if (status === undefined) {
        if (isTarget) return result(moved.length > 0 ? 'moved' : 'unchanged', from, moved, `${this.configKey(step.stage)} is not configured`)
        continue
      }
      try {
        await this.props.tracker.transitionTicket(id, status)
        moved.push(status)
      } catch (error) {
        return result('failed', from, moved, `could not move to "${status}": ${this.describe(error)}`)
      }
    }
    return result(moved.length > 0 ? 'moved' : 'unchanged', from, moved, moved.length > 0 ? null : 'no configured status to move to')
  }

  private stepsFor(event: TicketLifecycleEvent): Step[] {
    const started: Step = { stage: 'in-progress', status: this.props.inProgressStatus }
    const opened: Step = { stage: 'in-review', status: this.props.inReviewStatus }
    if (event === 'started') return [started]
    if (event === 'pr-opened') return [started, opened]
    const landed: Step =
      this.props.verificationStatus === undefined
        ? { stage: 'done', status: undefined }
        : { stage: 'verification', status: this.props.verificationStatus }
    return [started, opened, landed]
  }

  private async doneStatus(id: string): Promise<string | undefined> {
    const available = await this.props.tracker.listTransitions(id)
    return available.find((status) => this.statuses.stage(status) === 'done')
  }

  private configKey(stage: Step['stage']): string {
    if (stage === 'in-progress') return 'inProgressStatus'
    if (stage === 'in-review') return 'inReviewStatus'
    return 'verificationStatus'
  }

  private describe(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
  }

  static fromConfig(
    tracker: TicketLifecycleAdvancerProps['tracker'],
    config: { inProgressStatus?: string | undefined; inReviewStatus?: string | undefined; verificationStatus?: string | undefined },
  ): TicketLifecycleAdvancer {
    return new TicketLifecycleAdvancer({
      tracker,
      inProgressStatus: config.inProgressStatus,
      inReviewStatus: config.inReviewStatus,
      verificationStatus: config.verificationStatus,
    })
  }
}
