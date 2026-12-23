import type { ReviewThread } from '../pull-request-host/pull-request-host.js';
/**
 * Says why an agent may not close a review thread on its own, or null when it may. An agent closes a trusted
 * reviewer's non-blocking `fix` or `clarify` once its own reply is the last comment, outdated or not.
 * A `decide` belongs to a person, and a blocking finding to the reviewer that raised it.
 */
export declare class ThreadResolutionPolicy {
    refusal(thread: ReviewThread): string | null;
}
