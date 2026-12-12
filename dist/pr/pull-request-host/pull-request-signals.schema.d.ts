import { z } from 'zod';
export declare const PullRequestCheckSchema: z.ZodObject<{
    name: z.ZodString;
    status: z.ZodString;
    conclusion: z.ZodNullable<z.ZodString>;
}, z.core.$strip>;
export declare const ReviewerUsageLimitSchema: z.ZodObject<{
    resetsAt: z.ZodNullable<z.ZodString>;
    resetText: z.ZodNullable<z.ZodString>;
}, z.core.$strip>;
export declare const PullRequestSignalsSchema: z.ZodObject<{
    ticket: z.ZodString;
    number: z.ZodNumber;
    url: z.ZodString;
    title: z.ZodString;
    state: z.ZodEnum<{
        open: "open";
        merged: "merged";
        closed: "closed";
    }>;
    isDraft: z.ZodBoolean;
    headSha: z.ZodString;
    headRefName: z.ZodString;
    baseRefName: z.ZodString;
    labels: z.ZodArray<z.ZodString>;
    mergeable: z.ZodEnum<{
        MERGEABLE: "MERGEABLE";
        CONFLICTING: "CONFLICTING";
        UNKNOWN: "UNKNOWN";
    }>;
    mergeStateStatus: z.ZodEnum<{
        UNKNOWN: "UNKNOWN";
        BEHIND: "BEHIND";
        BLOCKED: "BLOCKED";
        CLEAN: "CLEAN";
        DIRTY: "DIRTY";
        DRAFT: "DRAFT";
        HAS_HOOKS: "HAS_HOOKS";
        UNSTABLE: "UNSTABLE";
    }>;
    checks: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        status: z.ZodString;
        conclusion: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>>;
    checksTruncated: z.ZodBoolean;
    unresolvedThreads: z.ZodNumber;
    outdatedThreads: z.ZodNumber;
    reviewerVerdict: z.ZodNullable<z.ZodObject<{
        sha: z.ZodString;
        outcome: z.ZodEnum<{
            APPROVED: "APPROVED";
            CHANGES_NEEDED: "CHANGES_NEEDED";
            ESCALATE: "ESCALATE";
            INCOMPLETE: "INCOMPLETE";
        }>;
    }, z.core.$strip>>;
    reviewerUsageLimit: z.ZodNullable<z.ZodObject<{
        resetsAt: z.ZodNullable<z.ZodString>;
        resetText: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type ReviewerUsageLimit = z.infer<typeof ReviewerUsageLimitSchema>;
export type PullRequestCheck = z.infer<typeof PullRequestCheckSchema>;
export type PullRequestSignals = z.infer<typeof PullRequestSignalsSchema>;
/** Signals for a pull request read by number, where no ticket was matched. */
export type PullRequestStatus = Omit<PullRequestSignals, 'ticket'>;
export interface PullRequestSignalsOptions {
    /**
     * Login whose state marker counts as the review verdict; an entry ending in `[bot]` trusts only the Bot with that login.
     * Unset when the merge policy names no reviewer, so the verdict is always null.
     */
    reviewer?: string | undefined;
}
