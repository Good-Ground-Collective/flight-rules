import { z } from 'zod'

export type TicketStatusClass = 'todo' | 'in-progress' | 'in-review' | 'done'

/** Where a ticket sits on the board, finer than its class: verification is merged work that the build lane counts as done. */
export type TicketLifecycleStage = 'todo' | 'in-progress' | 'in-review' | 'verification' | 'done'

const propsSchema = z
  .object({
    inProgressStatus: z.string().optional(),
    inReviewStatus: z.string().optional(),
    verificationStatus: z.string().optional(),
    doneStatus: z.string().optional(),
  })
  .default({})

export type TicketStatusClassifierProps = z.input<typeof propsSchema>

const doneStatuses = new Set(['closed', 'done', 'resolved', 'complete', 'completed'])
const todoStatuses = new Set(['open', 'to-do', 'todo', 'backlog', 'new', 'ready', 'ready-for-development', 'selected-for-development', 'planned', 'triage'])

/**
 * The one tracker-neutral answer to "where is this ticket": every tracker status
 * string maps to todo, in-progress, in-review or done. Tracker statuses are
 * display names on some trackers, so "In Review" and "in-review" must match.
 * A verification status counts as done: the PR merged and the build lane is finished with it.
 * Configured names count only where a caller passes them in: missions, dependency plans and
 * ticket moves do; epic-boundary checks and GitHub epic progress use the built-in names alone.
 */
export class TicketStatusClassifier {
  private readonly inProgress: string | undefined
  private readonly inReview: string | undefined
  private readonly verification: string | undefined
  private readonly done: string | undefined

  constructor(props: TicketStatusClassifierProps = {}) {
    const parsed = propsSchema.parse(props)
    this.inProgress = parsed.inProgressStatus === undefined ? undefined : this.normalize(parsed.inProgressStatus)
    this.inReview = parsed.inReviewStatus === undefined ? undefined : this.normalize(parsed.inReviewStatus)
    this.verification = parsed.verificationStatus === undefined ? undefined : this.normalize(parsed.verificationStatus)
    this.done = parsed.doneStatus === undefined ? undefined : this.normalize(parsed.doneStatus)
  }

  normalize(status: string): string {
    return status.trim().toLowerCase().replace(/[\s-]+/g, '-')
  }

  stage(status: string): TicketLifecycleStage {
    const normalized = this.normalize(status)
    if (doneStatuses.has(normalized) || normalized === this.done) return 'done'
    if (normalized === 'verification' || normalized === this.verification) return 'verification'
    if (normalized === 'in-review' || normalized === this.inReview) return 'in-review'
    if (normalized === 'in-progress' || normalized === this.inProgress) return 'in-progress'
    return 'todo'
  }

  /** Whether the status is one this classifier knows, rather than an unfamiliar one it files under todo. */
  isRecognized(status: string): boolean {
    return this.stage(status) !== 'todo' || todoStatuses.has(this.normalize(status))
  }

  classify(status: string): TicketStatusClass {
    const stage = this.stage(status)
    return stage === 'verification' ? 'done' : stage
  }

  isDone(status: string): boolean {
    return this.classify(status) === 'done'
  }

  isOpen(status: string): boolean {
    return !this.isDone(status)
  }
}
