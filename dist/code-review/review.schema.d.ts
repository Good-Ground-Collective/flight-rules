import { z } from "zod";
/** Published declarations name the version as a literal type so consumers need not install the standards. */
export declare const reviewContractVersion: 1;
export declare const reviewSchemaRevision: 1;
export declare const ReviewOutcomeSchema: z.ZodEnum<{
    APPROVED: "APPROVED";
    CHANGES_NEEDED: "CHANGES_NEEDED";
    ESCALATE: "ESCALATE";
    INCOMPLETE: "INCOMPLETE";
}>;
export declare const FindingIdSchema: z.ZodString;
export declare const HeadShaSchema: z.ZodString;
export declare const ReviewPathSchema: z.ZodString;
export declare const CategorySchema: z.ZodEnum<{
    docs: "docs";
    security: "security";
    correctness: "correctness";
    data: "data";
    deployment: "deployment";
    design: "design";
    testing: "testing";
    performance: "performance";
    readability: "readability";
}>;
export declare const SeveritySchema: z.ZodEnum<{
    critical: "critical";
    major: "major";
    minor: "minor";
    trivial: "trivial";
}>;
export declare const NewFindingSchema: z.ZodType<{
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    label: "praise" | "note" | "thought";
    blocking: false;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    details?: string | undefined;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}, {
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    label: "praise" | "note" | "thought";
    blocking: false;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    details?: string | undefined;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}, z.core.$ZodTypeInternals<{
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    label: "praise" | "note" | "thought";
    blocking: false;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    details?: string | undefined;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}, {
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    label: "praise" | "note" | "thought";
    blocking: false;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    details?: string | undefined;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}>>;
export declare const ActionableFindingSchema: z.ZodType<{
    id: string;
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}, {
    id: string;
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}, z.core.$ZodTypeInternals<{
    id: string;
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}, {
    id: string;
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}>>;
export declare const StoredFindingSchema: z.ZodType<{
    id: string;
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    label: "praise" | "note" | "thought";
    blocking: false;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    details?: string | undefined;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}, {
    id: string;
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    label: "praise" | "note" | "thought";
    blocking: false;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    details?: string | undefined;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}, z.core.$ZodTypeInternals<{
    id: string;
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    label: "praise" | "note" | "thought";
    blocking: false;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    details?: string | undefined;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}, {
    id: string;
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    type: "fix" | "clarify";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    type: "decide";
    decision_owner: string;
    decision_options: {
        id: string;
        description: string;
    }[];
    label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
    blocking: boolean;
    severity: "critical" | "major" | "minor" | "trivial";
    details: string;
    resolved_when: string;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
} | {
    id: string;
    label: "praise" | "note" | "thought";
    blocking: false;
    path: string;
    line: number;
    subject: string;
    discussion: string;
    details?: string | undefined;
    start_line?: number | undefined;
    category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
    related_finding_id?: string | undefined;
}>>;
export declare const ReviewEvidenceSchema: z.ZodType<{
    kind: "github_comment";
    comment_id: number;
    url: string;
} | {
    kind: "code";
    commit_sha: string;
    path: string;
    line: number;
} | {
    kind: "commit";
    sha: string;
} | {
    kind: "check_run";
    check_run_id: number;
    commit_sha: string;
} | {
    kind: "document";
    url: string;
} | {
    kind: "verification";
    commit_sha: string;
    command: string;
    result: "passed";
    report_url: string;
} | {
    kind: "thread_resolution";
    thread_id: string;
    author_id: number;
}, {
    kind: "github_comment";
    comment_id: number;
    url: string;
} | {
    kind: "code";
    commit_sha: string;
    path: string;
    line: number;
} | {
    kind: "commit";
    sha: string;
} | {
    kind: "check_run";
    check_run_id: number;
    commit_sha: string;
} | {
    kind: "document";
    url: string;
} | {
    kind: "verification";
    commit_sha: string;
    command: string;
    result: "passed";
    report_url: string;
} | {
    kind: "thread_resolution";
    thread_id: string;
    author_id: number;
}, z.core.$ZodTypeInternals<{
    kind: "github_comment";
    comment_id: number;
    url: string;
} | {
    kind: "code";
    commit_sha: string;
    path: string;
    line: number;
} | {
    kind: "commit";
    sha: string;
} | {
    kind: "check_run";
    check_run_id: number;
    commit_sha: string;
} | {
    kind: "document";
    url: string;
} | {
    kind: "verification";
    commit_sha: string;
    command: string;
    result: "passed";
    report_url: string;
} | {
    kind: "thread_resolution";
    thread_id: string;
    author_id: number;
}, {
    kind: "github_comment";
    comment_id: number;
    url: string;
} | {
    kind: "code";
    commit_sha: string;
    path: string;
    line: number;
} | {
    kind: "commit";
    sha: string;
} | {
    kind: "check_run";
    check_run_id: number;
    commit_sha: string;
} | {
    kind: "document";
    url: string;
} | {
    kind: "verification";
    commit_sha: string;
    command: string;
    result: "passed";
    report_url: string;
} | {
    kind: "thread_resolution";
    thread_id: string;
    author_id: number;
}>>;
export declare const DecisionAnswerSchema: z.ZodType<{
    comment_id: number;
    author_id: number;
    option_id: string;
}, {
    comment_id: number;
    author_id: number;
    option_id: string;
}, z.core.$ZodTypeInternals<{
    comment_id: number;
    author_id: number;
    option_id: string;
}, {
    comment_id: number;
    author_id: number;
    option_id: string;
}>>;
export declare const PriorFindingSchema: z.ZodType<{
    status: "resolved";
    evidence: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[];
    id: string;
    reason: string;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
} | {
    status: "withdrawn";
    evidence: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[];
    withdrawal_basis: "incorrect" | "no_longer_applicable" | "dismissed";
    id: string;
    reason: string;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
} | {
    status: "still_open";
    id: string;
    reason: string;
    evidence?: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[] | undefined;
    updated_finding?: {
        id: string;
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        id: string;
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | undefined;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
}, {
    status: "resolved";
    evidence: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[];
    id: string;
    reason: string;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
} | {
    status: "withdrawn";
    evidence: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[];
    withdrawal_basis: "incorrect" | "no_longer_applicable" | "dismissed";
    id: string;
    reason: string;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
} | {
    status: "still_open";
    id: string;
    reason: string;
    evidence?: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[] | undefined;
    updated_finding?: {
        id: string;
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        id: string;
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | undefined;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
}, z.core.$ZodTypeInternals<{
    status: "resolved";
    evidence: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[];
    id: string;
    reason: string;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
} | {
    status: "withdrawn";
    evidence: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[];
    withdrawal_basis: "incorrect" | "no_longer_applicable" | "dismissed";
    id: string;
    reason: string;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
} | {
    status: "still_open";
    id: string;
    reason: string;
    evidence?: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[] | undefined;
    updated_finding?: {
        id: string;
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        id: string;
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | undefined;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
}, {
    status: "resolved";
    evidence: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[];
    id: string;
    reason: string;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
} | {
    status: "withdrawn";
    evidence: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[];
    withdrawal_basis: "incorrect" | "no_longer_applicable" | "dismissed";
    id: string;
    reason: string;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
} | {
    status: "still_open";
    id: string;
    reason: string;
    evidence?: ({
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    })[] | undefined;
    updated_finding?: {
        id: string;
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        id: string;
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | undefined;
    reply?: string | undefined;
    decision?: {
        comment_id: number;
        author_id: number;
        option_id: string;
    } | undefined;
}>>;
export declare const ReviewSchema: z.ZodType<{
    findings: ({
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        label: "praise" | "note" | "thought";
        blocking: false;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        details?: string | undefined;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    })[];
    prior_findings: ({
        status: "resolved";
        evidence: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[];
        id: string;
        reason: string;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    } | {
        status: "withdrawn";
        evidence: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[];
        withdrawal_basis: "incorrect" | "no_longer_applicable" | "dismissed";
        id: string;
        reason: string;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    } | {
        status: "still_open";
        id: string;
        reason: string;
        evidence?: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[] | undefined;
        updated_finding?: {
            id: string;
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            type: "fix" | "clarify";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            type: "decide";
            decision_owner: string;
            decision_options: {
                id: string;
                description: string;
            }[];
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | undefined;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    })[];
    contract_version: 1;
    schema_revision: 1;
    head_sha: string;
    review_complete: boolean;
    summary: string;
    outcome: "APPROVED" | "CHANGES_NEEDED" | "ESCALATE" | "INCOMPLETE";
    outcome_reason: string;
    remaining_risk: string;
    incomplete_reason?: string | undefined;
    extensions?: Record<string, z.core.util.JSONType> | undefined;
}, {
    findings: ({
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        label: "praise" | "note" | "thought";
        blocking: false;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        details?: string | undefined;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    })[];
    prior_findings: ({
        status: "resolved";
        evidence: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[];
        id: string;
        reason: string;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    } | {
        status: "withdrawn";
        evidence: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[];
        withdrawal_basis: "incorrect" | "no_longer_applicable" | "dismissed";
        id: string;
        reason: string;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    } | {
        status: "still_open";
        id: string;
        reason: string;
        evidence?: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[] | undefined;
        updated_finding?: {
            id: string;
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            type: "fix" | "clarify";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            type: "decide";
            decision_owner: string;
            decision_options: {
                id: string;
                description: string;
            }[];
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | undefined;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    })[];
    contract_version: 1;
    schema_revision: 1;
    head_sha: string;
    review_complete: boolean;
    summary: string;
    outcome: "APPROVED" | "CHANGES_NEEDED" | "ESCALATE" | "INCOMPLETE";
    outcome_reason: string;
    remaining_risk: string;
    incomplete_reason?: string | undefined;
    extensions?: Record<string, z.core.util.JSONType> | undefined;
}, z.core.$ZodTypeInternals<{
    findings: ({
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        label: "praise" | "note" | "thought";
        blocking: false;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        details?: string | undefined;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    })[];
    prior_findings: ({
        status: "resolved";
        evidence: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[];
        id: string;
        reason: string;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    } | {
        status: "withdrawn";
        evidence: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[];
        withdrawal_basis: "incorrect" | "no_longer_applicable" | "dismissed";
        id: string;
        reason: string;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    } | {
        status: "still_open";
        id: string;
        reason: string;
        evidence?: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[] | undefined;
        updated_finding?: {
            id: string;
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            type: "fix" | "clarify";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            type: "decide";
            decision_owner: string;
            decision_options: {
                id: string;
                description: string;
            }[];
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | undefined;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    })[];
    contract_version: 1;
    schema_revision: 1;
    head_sha: string;
    review_complete: boolean;
    summary: string;
    outcome: "APPROVED" | "CHANGES_NEEDED" | "ESCALATE" | "INCOMPLETE";
    outcome_reason: string;
    remaining_risk: string;
    incomplete_reason?: string | undefined;
    extensions?: Record<string, z.core.util.JSONType> | undefined;
}, {
    findings: ({
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        label: "praise" | "note" | "thought";
        blocking: false;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        details?: string | undefined;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    })[];
    prior_findings: ({
        status: "resolved";
        evidence: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[];
        id: string;
        reason: string;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    } | {
        status: "withdrawn";
        evidence: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[];
        withdrawal_basis: "incorrect" | "no_longer_applicable" | "dismissed";
        id: string;
        reason: string;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    } | {
        status: "still_open";
        id: string;
        reason: string;
        evidence?: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[] | undefined;
        updated_finding?: {
            id: string;
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            type: "fix" | "clarify";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            type: "decide";
            decision_owner: string;
            decision_options: {
                id: string;
                description: string;
            }[];
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | undefined;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    })[];
    contract_version: 1;
    schema_revision: 1;
    head_sha: string;
    review_complete: boolean;
    summary: string;
    outcome: "APPROVED" | "CHANGES_NEEDED" | "ESCALATE" | "INCOMPLETE";
    outcome_reason: string;
    remaining_risk: string;
    incomplete_reason?: string | undefined;
    extensions?: Record<string, z.core.util.JSONType> | undefined;
}>>;
export declare const TransportReviewSchema: z.ZodType<{
    findings: {
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish" | "praise" | "note" | "thought";
        blocking: boolean;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        type?: "fix" | "clarify" | "decide" | undefined;
        severity?: "critical" | "major" | "minor" | "trivial" | undefined;
        details?: string | undefined;
        resolved_when?: string | undefined;
        decision_owner?: string | undefined;
        decision_options?: {
            id: string;
            description: string;
        }[] | undefined;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    }[];
    prior_findings: {
        status: "resolved" | "withdrawn" | "still_open";
        id: string;
        reason: string;
        evidence?: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[] | undefined;
        withdrawal_basis?: "incorrect" | "no_longer_applicable" | "dismissed" | undefined;
        updated_finding?: {
            id: string;
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            type: "fix" | "clarify";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            type: "decide";
            decision_owner: string;
            decision_options: {
                id: string;
                description: string;
            }[];
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            label: "praise" | "note" | "thought";
            blocking: false;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            details?: string | undefined;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | undefined;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    }[];
    contract_version: 1;
    schema_revision: 1;
    head_sha: string;
    review_complete: boolean;
    summary: string;
    outcome: "APPROVED" | "CHANGES_NEEDED" | "ESCALATE" | "INCOMPLETE";
    outcome_reason: string;
    remaining_risk: string;
    incomplete_reason?: string | undefined;
    extensions?: Record<string, z.core.util.JSONType> | undefined;
}, {
    findings: {
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish" | "praise" | "note" | "thought";
        blocking: boolean;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        type?: "fix" | "clarify" | "decide" | undefined;
        severity?: "critical" | "major" | "minor" | "trivial" | undefined;
        details?: string | undefined;
        resolved_when?: string | undefined;
        decision_owner?: string | undefined;
        decision_options?: {
            id: string;
            description: string;
        }[] | undefined;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    }[];
    prior_findings: {
        status: "resolved" | "withdrawn" | "still_open";
        id: string;
        reason: string;
        evidence?: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[] | undefined;
        withdrawal_basis?: "incorrect" | "no_longer_applicable" | "dismissed" | undefined;
        updated_finding?: {
            id: string;
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            type: "fix" | "clarify";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            type: "decide";
            decision_owner: string;
            decision_options: {
                id: string;
                description: string;
            }[];
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            label: "praise" | "note" | "thought";
            blocking: false;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            details?: string | undefined;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | undefined;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    }[];
    contract_version: 1;
    schema_revision: 1;
    head_sha: string;
    review_complete: boolean;
    summary: string;
    outcome: "APPROVED" | "CHANGES_NEEDED" | "ESCALATE" | "INCOMPLETE";
    outcome_reason: string;
    remaining_risk: string;
    incomplete_reason?: string | undefined;
    extensions?: Record<string, z.core.util.JSONType> | undefined;
}, z.core.$ZodTypeInternals<{
    findings: {
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish" | "praise" | "note" | "thought";
        blocking: boolean;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        type?: "fix" | "clarify" | "decide" | undefined;
        severity?: "critical" | "major" | "minor" | "trivial" | undefined;
        details?: string | undefined;
        resolved_when?: string | undefined;
        decision_owner?: string | undefined;
        decision_options?: {
            id: string;
            description: string;
        }[] | undefined;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    }[];
    prior_findings: {
        status: "resolved" | "withdrawn" | "still_open";
        id: string;
        reason: string;
        evidence?: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[] | undefined;
        withdrawal_basis?: "incorrect" | "no_longer_applicable" | "dismissed" | undefined;
        updated_finding?: {
            id: string;
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            type: "fix" | "clarify";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            type: "decide";
            decision_owner: string;
            decision_options: {
                id: string;
                description: string;
            }[];
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            label: "praise" | "note" | "thought";
            blocking: false;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            details?: string | undefined;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | undefined;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    }[];
    contract_version: 1;
    schema_revision: 1;
    head_sha: string;
    review_complete: boolean;
    summary: string;
    outcome: "APPROVED" | "CHANGES_NEEDED" | "ESCALATE" | "INCOMPLETE";
    outcome_reason: string;
    remaining_risk: string;
    incomplete_reason?: string | undefined;
    extensions?: Record<string, z.core.util.JSONType> | undefined;
}, {
    findings: {
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish" | "praise" | "note" | "thought";
        blocking: boolean;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        type?: "fix" | "clarify" | "decide" | undefined;
        severity?: "critical" | "major" | "minor" | "trivial" | undefined;
        details?: string | undefined;
        resolved_when?: string | undefined;
        decision_owner?: string | undefined;
        decision_options?: {
            id: string;
            description: string;
        }[] | undefined;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    }[];
    prior_findings: {
        status: "resolved" | "withdrawn" | "still_open";
        id: string;
        reason: string;
        evidence?: ({
            kind: "github_comment";
            comment_id: number;
            url: string;
        } | {
            kind: "code";
            commit_sha: string;
            path: string;
            line: number;
        } | {
            kind: "commit";
            sha: string;
        } | {
            kind: "check_run";
            check_run_id: number;
            commit_sha: string;
        } | {
            kind: "document";
            url: string;
        } | {
            kind: "verification";
            commit_sha: string;
            command: string;
            result: "passed";
            report_url: string;
        } | {
            kind: "thread_resolution";
            thread_id: string;
            author_id: number;
        })[] | undefined;
        withdrawal_basis?: "incorrect" | "no_longer_applicable" | "dismissed" | undefined;
        updated_finding?: {
            id: string;
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            type: "fix" | "clarify";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            type: "decide";
            decision_owner: string;
            decision_options: {
                id: string;
                description: string;
            }[];
            label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
            blocking: boolean;
            severity: "critical" | "major" | "minor" | "trivial";
            details: string;
            resolved_when: string;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | {
            id: string;
            label: "praise" | "note" | "thought";
            blocking: false;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            details?: string | undefined;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        } | undefined;
        reply?: string | undefined;
        decision?: {
            comment_id: number;
            author_id: number;
            option_id: string;
        } | undefined;
    }[];
    contract_version: 1;
    schema_revision: 1;
    head_sha: string;
    review_complete: boolean;
    summary: string;
    outcome: "APPROVED" | "CHANGES_NEEDED" | "ESCALATE" | "INCOMPLETE";
    outcome_reason: string;
    remaining_risk: string;
    incomplete_reason?: string | undefined;
    extensions?: Record<string, z.core.util.JSONType> | undefined;
}>>;
export declare const FindingRecordSchema: z.ZodObject<{
    v: z.ZodLiteral<1>;
    schema_revision: z.ZodLiteral<1>;
    finding: z.ZodType<{
        id: string;
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        id: string;
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    }, {
        id: string;
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        id: string;
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    }, z.core.$ZodTypeInternals<{
        id: string;
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        id: string;
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    }, {
        id: string;
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        type: "fix" | "clarify";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    } | {
        id: string;
        type: "decide";
        decision_owner: string;
        decision_options: {
            id: string;
            description: string;
        }[];
        label: "chore" | "issue" | "todo" | "suggestion" | "question" | "nitpick" | "typo" | "polish";
        blocking: boolean;
        severity: "critical" | "major" | "minor" | "trivial";
        details: string;
        resolved_when: string;
        path: string;
        line: number;
        subject: string;
        discussion: string;
        start_line?: number | undefined;
        category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
        related_finding_id?: string | undefined;
    }>>;
    status: z.ZodEnum<{
        resolved: "resolved";
        withdrawn: "withdrawn";
        open: "open";
    }>;
    evidence: z.ZodArray<z.ZodType<{
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    }, {
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    }, z.core.$ZodTypeInternals<{
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    }, {
        kind: "github_comment";
        comment_id: number;
        url: string;
    } | {
        kind: "code";
        commit_sha: string;
        path: string;
        line: number;
    } | {
        kind: "commit";
        sha: string;
    } | {
        kind: "check_run";
        check_run_id: number;
        commit_sha: string;
    } | {
        kind: "document";
        url: string;
    } | {
        kind: "verification";
        commit_sha: string;
        command: string;
        result: "passed";
        report_url: string;
    } | {
        kind: "thread_resolution";
        thread_id: string;
        author_id: number;
    }>>>;
    decision: z.ZodOptional<z.ZodType<{
        comment_id: number;
        author_id: number;
        option_id: string;
    }, {
        comment_id: number;
        author_id: number;
        option_id: string;
    }, z.core.$ZodTypeInternals<{
        comment_id: number;
        author_id: number;
        option_id: string;
    }, {
        comment_id: number;
        author_id: number;
        option_id: string;
    }>>>;
}, z.core.$strict>;
export declare const ReviewStateSchema: z.ZodObject<{
    v: z.ZodLiteral<1>;
    schema_revision: z.ZodLiteral<1>;
    sha: z.ZodString;
    outcome: z.ZodEnum<{
        APPROVED: "APPROVED";
        CHANGES_NEEDED: "CHANGES_NEEDED";
        ESCALATE: "ESCALATE";
        INCOMPLETE: "INCOMPLETE";
    }>;
    records: z.ZodArray<z.ZodUnion<readonly [z.ZodObject<{
        id: z.ZodString;
        status: z.ZodEnum<{
            resolved: "resolved";
            withdrawn: "withdrawn";
            open: "open";
        }>;
        location: z.ZodUnion<readonly [z.ZodObject<{
            kind: z.ZodLiteral<"review_comment">;
            comment_id: z.ZodNumber;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"review_body">;
            review_id: z.ZodNumber;
        }, z.core.$strict>]>;
    }, z.core.$strict>, z.ZodObject<{
        id: z.ZodString;
        status: z.ZodLiteral<"informational">;
        fingerprint: z.ZodString;
        finding: z.ZodOptional<z.ZodType<{
            id: string;
            label: "praise" | "note" | "thought";
            blocking: false;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            details?: string | undefined;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        }, {
            id: string;
            label: "praise" | "note" | "thought";
            blocking: false;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            details?: string | undefined;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        }, z.core.$ZodTypeInternals<{
            id: string;
            label: "praise" | "note" | "thought";
            blocking: false;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            details?: string | undefined;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        }, {
            id: string;
            label: "praise" | "note" | "thought";
            blocking: false;
            path: string;
            line: number;
            subject: string;
            discussion: string;
            details?: string | undefined;
            start_line?: number | undefined;
            category?: "docs" | "security" | "correctness" | "data" | "deployment" | "design" | "testing" | "performance" | "readability" | undefined;
            related_finding_id?: string | undefined;
        }>>>;
    }, z.core.$strict>]>>;
}, z.core.$strict>;
export type Review = z.infer<typeof ReviewSchema>;
export type Severity = z.infer<typeof SeveritySchema>;
export type NewFinding = z.infer<typeof NewFindingSchema>;
export type ActionableFinding = z.infer<typeof ActionableFindingSchema>;
export type StoredFinding = z.infer<typeof StoredFindingSchema>;
export type ReviewEvidence = z.infer<typeof ReviewEvidenceSchema>;
export type DecisionAnswer = z.infer<typeof DecisionAnswerSchema>;
export type FindingRecord = z.infer<typeof FindingRecordSchema>;
export type ReviewState = z.infer<typeof ReviewStateSchema>;
export type ReviewOutcome = z.infer<typeof ReviewOutcomeSchema>;
export type PriorFinding = z.infer<typeof PriorFindingSchema>;
