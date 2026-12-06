import { z } from 'zod'

export type TicketStatusClass = 'todo' | 'in-progress' | 'in-review' | 'done'

const propsSchema = z
  .object({
    inProgressStatus: z.string().optional(),
    inReviewStatus: z.string().optional(),
  })
  .default({})

export type TicketStatusClassifierProps = z.input<typeof propsSchema>

const doneStatuses = new Set(['closed', 'done', 'resolved', 'complete', 'completed'])

/**
 * The one tracker-neutral answer to "where is this ticket": every tracker status
 * string maps to todo, in-progress, in-review or done. Tracker statuses are
 * display names on some trackers, so "In Review" and "in-review" must match.
 */
export class TicketStatusClassifier {
  private readonly inProgress: string | undefined
  private readonly inReview: string | undefined

  constructor(props: TicketStatusClassifierProps = {}) {
    const parsed = propsSchema.parse(props)
    this.inProgress = parsed.inProgressStatus === undefined ? undefined : this.normalize(parsed.inProgressStatus)
    this.inReview = parsed.inReviewStatus === undefined ? undefined : this.normalize(parsed.inReviewStatus)
  }

  normalize(status: string): string {
    return status.trim().toLowerCase().replace(/[\s-]+/g, '-')
  }

  classify(status: string): TicketStatusClass {
    const normalized = this.normalize(status)
    if (doneStatuses.has(normalized)) return 'done'
    if (normalized === 'in-review' || normalized === this.inReview) return 'in-review'
    if (normalized === 'in-progress' || normalized === this.inProgress) return 'in-progress'
    return 'todo'
  }

  isDone(status: string): boolean {
    return this.classify(status) === 'done'
  }

  isOpen(status: string): boolean {
    return !this.isDone(status)
  }
}
