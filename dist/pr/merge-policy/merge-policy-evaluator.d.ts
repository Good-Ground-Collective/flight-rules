import type { PullRequestStatus } from '../pull-request-host/pull-request-signals.schema.js';
import type { MergeDecision, MergePolicy } from './merge-policy.schema.js';
/** Turns a merge policy and a pull request's signals into `ready` or `blocked`; performs no I/O. */
export declare class MergePolicyEvaluator {
    evaluate(policy: MergePolicy, signals: PullRequestStatus): MergeDecision;
    /**
     * The policy names the reviewer by login, not by check, so a skipped check is treated as the reviewer's own when
     * its name mentions "review" or the reviewer login; a skipped review job must never pass for a review.
     */
    private isReviewerCheck;
}
