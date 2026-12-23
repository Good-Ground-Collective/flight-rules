import type { ReviewThread } from '../pull-request-host/pull-request-host.js'

/**
 * Says why an agent may not close a review thread on its own, or null when it may. An agent closes a trusted
 * reviewer's non-blocking `fix` or `clarify` once someone else has had the last word in the thread, outdated or not.
 * A `decide` belongs to a person, and a blocking finding to the reviewer that raised it.
 */
export class ThreadResolutionPolicy {
  refusal(thread: ReviewThread): string | null {
    if (thread.markerError !== null) return `the reviewer's finding marker is malformed: ${thread.markerError}`
    if (thread.finding === null) return 'it carries no finding from a trusted reviewer, so its author closes it'
    const { finding } = thread.finding
    if (finding.type === 'decide') return 'it is a decision, which a person answers'
    if (finding.blocking) return 'it is blocking, so the reviewer closes it on its next pass'
    if (thread.commentsTruncated) return 'it has more comments than were read, so its last reply is unknown'
    const root = thread.comments[0]
    const last = thread.comments.at(-1)
    if (root === undefined || last === undefined || (last.authorLogin === root.authorLogin && last.authorType === root.authorType)) {
      return 'the reviewer has the last word; reply with the fix or the explanation first'
    }
    return null
  }
}
