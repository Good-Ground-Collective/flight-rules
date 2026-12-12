import type { PullRequestStatus } from '../pull-request-host/pull-request-signals.schema.js';
import type { MergeDecision, MergePolicy } from './merge-policy.schema.js';
/** Turns a merge policy and a pull request's signals into `ready` or `blocked`; performs no I/O. */
export declare class MergePolicyEvaluator {
    private readonly reviewerChecks;
    evaluate(policy: MergePolicy, signals: PullRequestStatus): MergeDecision;
    private describeReset;
}
