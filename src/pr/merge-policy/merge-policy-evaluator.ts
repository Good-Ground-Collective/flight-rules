import type { PullRequestStatus } from '../pull-request-host/pull-request-signals.schema.js'
import type { MergeBlocker, MergeBlockerCode, MergeDecision, MergePolicy } from './merge-policy.schema.js'

const humanCodes: ReadonlySet<MergeBlockerCode> = new Set(['policy-never', 'hold-label', 'outdated-threads', 'merge-state-blocked'])
const passingConclusions = new Set(['success', 'neutral', 'skipped'])

/** Turns a merge policy and a pull request's signals into `ready` or `blocked`; performs no I/O. */
export class MergePolicyEvaluator {
  evaluate(policy: MergePolicy, signals: PullRequestStatus): MergeDecision {
    const reasons: MergeBlocker[] = []
    const block = (code: MergeBlockerCode, detail: string, human = humanCodes.has(code)): void => {
      reasons.push({ code, detail, clearedBy: human ? 'human' : 'agent' })
    }

    if (policy.mode === 'never') block('policy-never', 'the repository merge policy mode is "never"')
    if (signals.state !== 'open') block('not-open', `pull request is ${signals.state}`)
    if (signals.isDraft) block('draft', 'pull request is a draft')

    const holds = new Set(policy.holdLabels.map((label) => label.toLowerCase()))
    const held = signals.labels.filter((label) => holds.has(label.toLowerCase()))
    if (held.length > 0) block('hold-label', `hold label present: ${held.join(', ')}`)

    const verdict = signals.reviewerVerdict
    if (verdict === null) {
      block('no-reviewer-verdict', 'no reviewer verdict marker found')
    } else {
      if (verdict.sha !== signals.headSha) block('verdict-stale', `verdict is for ${verdict.sha}, head is ${signals.headSha}`)
      if (verdict.outcome !== 'APPROVED') {
        block('verdict-not-approved', `reviewer outcome is ${verdict.outcome}`, verdict.outcome === 'ESCALATE')
      }
    }

    const pending = signals.checks.filter((check) => check.status !== 'completed')
    if (pending.length > 0) block('checks-pending', `checks not finished: ${pending.map((check) => check.name).join(', ')}`)
    const failed = signals.checks.filter(
      (check) =>
        check.status === 'completed' &&
        (check.conclusion === null ||
          !passingConclusions.has(check.conclusion) ||
          (check.conclusion === 'skipped' && this.isReviewerCheck(check.name, policy.reviewer))),
    )
    if (failed.length > 0) {
      block('checks-failed', `checks did not succeed: ${failed.map((check) => `${check.name} (${check.conclusion})`).join(', ')}`)
    }
    if (signals.checksTruncated) block('checks-truncated', 'the head commit has more checks than were read')

    const outdated = Math.min(signals.outdatedThreads, signals.unresolvedThreads)
    const current = signals.unresolvedThreads - outdated
    if (current > 0) block('unresolved-threads', `${current} unresolved review thread(s)`)
    if (outdated > 0) {
      block('outdated-threads', `${outdated} unresolved outdated review thread(s): a person resolves each one or says it still applies`)
    }

    if (signals.mergeable === 'CONFLICTING') block('conflicting', 'pull request has merge conflicts')
    if (signals.mergeable === 'UNKNOWN' || signals.mergeStateStatus === 'UNKNOWN') {
      block('merge-state-unknown', 'GitHub has not computed the merge state yet')
    }
    const state = signals.mergeStateStatus
    if (state === 'BEHIND') block('behind', 'branch is behind its base')
    if (state === 'DIRTY' && signals.mergeable !== 'CONFLICTING') block('conflicting', 'merge state is DIRTY')
    if (state === 'UNSTABLE' && failed.length === 0) block('checks-failed', 'merge state is UNSTABLE')
    if (state === 'DRAFT' && !signals.isDraft) block('draft', 'merge state is DRAFT')
    if (state === 'BLOCKED') {
      // Branch protection also reports BLOCKED while checks run or threads stay open, so it needs a person only
      // when no reason an agent or waiting clears explains it.
      const explained = reasons.some((reason) => reason.clearedBy === 'agent')
      block('merge-state-blocked', 'branch protection blocks the merge', !explained)
    }

    if (reasons.length > 0) return { status: 'blocked', reasons }
    return { status: 'ready', headSha: signals.headSha, method: policy.method, deleteBranch: policy.deleteBranch }
  }

  /**
   * The policy names the reviewer by login, not by check, so a skipped check is treated as the reviewer's own when
   * its name mentions "review" or the reviewer login; a skipped review job must never pass for a review.
   */
  private isReviewerCheck(name: string, reviewer: string | undefined): boolean {
    const lower = name.toLowerCase()
    if (lower.includes('review')) return true
    const login = reviewer?.toLowerCase().replace(/\[bot\]$/, '')
    return login !== undefined && login !== '' && lower.includes(login)
  }
}
