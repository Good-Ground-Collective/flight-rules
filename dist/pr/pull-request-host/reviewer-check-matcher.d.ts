/**
 * The policy names the reviewer by login, not by check, so a check is treated as the reviewer's own when its name
 * mentions "review" or the reviewer login; a skipped review job must never pass for a review.
 */
export declare class ReviewerCheckMatcher {
    matches(name: string, reviewer: string | undefined): boolean;
    /** Stricter than `matches`: "review" must not follow a letter, so a `preview` check is not the reviewer's. */
    matchesReviewerRun(name: string, reviewer: string | undefined): boolean;
    private mentionsLogin;
}
