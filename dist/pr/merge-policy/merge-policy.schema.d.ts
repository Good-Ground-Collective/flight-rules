import { z } from 'zod';
export declare const MergePolicySchema: z.ZodObject<{
    v: z.ZodLiteral<1>;
    mode: z.ZodDefault<z.ZodEnum<{
        never: "never";
        "when-ready": "when-ready";
    }>>;
    reviewer: z.ZodOptional<z.ZodString>;
    holdLabels: z.ZodDefault<z.ZodArray<z.ZodString>>;
    method: z.ZodDefault<z.ZodEnum<{
        merge: "merge";
        squash: "squash";
        rebase: "rebase";
    }>>;
    deleteBranch: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strict>;
export declare const MergeBlockerCodeSchema: z.ZodEnum<{
    draft: "draft";
    "policy-never": "policy-never";
    "not-open": "not-open";
    "hold-label": "hold-label";
    "no-reviewer-verdict": "no-reviewer-verdict";
    "verdict-not-approved": "verdict-not-approved";
    "verdict-stale": "verdict-stale";
    "reviewer-usage-limit": "reviewer-usage-limit";
    "checks-pending": "checks-pending";
    "checks-failed": "checks-failed";
    "checks-truncated": "checks-truncated";
    "unresolved-threads": "unresolved-threads";
    "outdated-threads": "outdated-threads";
    conflicting: "conflicting";
    "merge-state-unknown": "merge-state-unknown";
    "merge-state-blocked": "merge-state-blocked";
    behind: "behind";
}>;
export declare const MergeBlockerSchema: z.ZodObject<{
    code: z.ZodEnum<{
        draft: "draft";
        "policy-never": "policy-never";
        "not-open": "not-open";
        "hold-label": "hold-label";
        "no-reviewer-verdict": "no-reviewer-verdict";
        "verdict-not-approved": "verdict-not-approved";
        "verdict-stale": "verdict-stale";
        "reviewer-usage-limit": "reviewer-usage-limit";
        "checks-pending": "checks-pending";
        "checks-failed": "checks-failed";
        "checks-truncated": "checks-truncated";
        "unresolved-threads": "unresolved-threads";
        "outdated-threads": "outdated-threads";
        conflicting: "conflicting";
        "merge-state-unknown": "merge-state-unknown";
        "merge-state-blocked": "merge-state-blocked";
        behind: "behind";
    }>;
    detail: z.ZodString;
    clearedBy: z.ZodEnum<{
        agent: "agent";
        human: "human";
    }>;
}, z.core.$strip>;
export declare const MergeDecisionSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    status: z.ZodLiteral<"ready">;
    headSha: z.ZodString;
    method: z.ZodEnum<{
        merge: "merge";
        squash: "squash";
        rebase: "rebase";
    }>;
    deleteBranch: z.ZodBoolean;
}, z.core.$strip>, z.ZodObject<{
    status: z.ZodLiteral<"blocked">;
    reasons: z.ZodArray<z.ZodObject<{
        code: z.ZodEnum<{
            draft: "draft";
            "policy-never": "policy-never";
            "not-open": "not-open";
            "hold-label": "hold-label";
            "no-reviewer-verdict": "no-reviewer-verdict";
            "verdict-not-approved": "verdict-not-approved";
            "verdict-stale": "verdict-stale";
            "reviewer-usage-limit": "reviewer-usage-limit";
            "checks-pending": "checks-pending";
            "checks-failed": "checks-failed";
            "checks-truncated": "checks-truncated";
            "unresolved-threads": "unresolved-threads";
            "outdated-threads": "outdated-threads";
            conflicting: "conflicting";
            "merge-state-unknown": "merge-state-unknown";
            "merge-state-blocked": "merge-state-blocked";
            behind: "behind";
        }>;
        detail: z.ZodString;
        clearedBy: z.ZodEnum<{
            agent: "agent";
            human: "human";
        }>;
    }, z.core.$strip>>;
}, z.core.$strip>], "status">;
export type MergePolicy = z.infer<typeof MergePolicySchema>;
export type MergeBlockerCode = z.infer<typeof MergeBlockerCodeSchema>;
export type MergeBlocker = z.infer<typeof MergeBlockerSchema>;
export type MergeDecision = z.infer<typeof MergeDecisionSchema>;
