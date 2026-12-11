import { z } from 'zod';
export declare const missionActions: readonly ["start", "merge", "remediate", "close", "wait", "human", "none"];
export declare const missionAgentActions: readonly ["start", "merge", "remediate", "close"];
export declare const missionBuckets: readonly ["startable", "inFlight", "mergeable", "awaitingHuman", "blocked", "done"];
/** Most items one bucket carries; the classifier drops the rest and warns. */
export declare const missionBucketLimit = 200;
/** Most reasons one item carries. */
export declare const missionReasonLimit = 8;
/** Longest reason detail, in characters. */
export declare const missionDetailLimit = 200;
/** Most warnings a status carries. */
export declare const missionWarningLimit = 50;
/** Longest warning, in characters. */
export declare const missionWarningLength = 500;
/** Most dependency cycles a status lists. */
export declare const missionCycleLimit = 50;
/** Tickets in flight at once, building and in review together, when config sets no `maxTicketsInFlight`. */
export declare const missionMaxTicketsInFlightDefault = 3;
export declare const missionRepositoryLimit = 100;
/** Highest wave an item reports. */
export declare const missionWaveLimit = 1000;
export declare const MissionActionSchema: z.ZodEnum<{
    merge: "merge";
    none: "none";
    start: "start";
    human: "human";
    remediate: "remediate";
    close: "close";
    wait: "wait";
}>;
export declare const MissionReasonCodeSchema: z.ZodEnum<{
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
    "policy-ready": "policy-ready";
    "ready-to-start": "ready-to-start";
    "ticket-done": "ticket-done";
    "no-open-pr": "no-open-pr";
    "in-review-without-pr": "in-review-without-pr";
    "external-blocker": "external-blocker";
    "epic-not-in-flight": "epic-not-in-flight";
    "waiting-on-blocker": "waiting-on-blocker";
    "merged-pending-close": "merged-pending-close";
    "wip-limit": "wip-limit";
    "repository-unset": "repository-unset";
    "repository-no-clone": "repository-no-clone";
    "repository-ambiguous-clone": "repository-ambiguous-clone";
}>;
/** Most review logins a go-ahead trusts. */
export declare const missionTrustedLoginLimit = 50;
/** Most tickets a go-ahead's subset names. */
export declare const missionSubsetLimit = 200;
/** Most settled items a run keeps. */
export declare const missionSettledLimit = 200;
/** Longest settle reason, in characters. */
export declare const missionSettleReasonLength = 500;
export declare const MissionGoAheadSchema: z.ZodObject<{
    givenAt: z.ZodString;
    trustedLogins: z.ZodArray<z.ZodString>;
    baseBranch: z.ZodNullable<z.ZodString>;
    bases: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
    subset: z.ZodNullable<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
export declare const MissionSettledItemSchema: z.ZodObject<{
    ticket: z.ZodString;
    action: z.ZodEnum<{
        merge: "merge";
        none: "none";
        start: "start";
        human: "human";
        remediate: "remediate";
        close: "close";
        wait: "wait";
    }>;
    headSha: z.ZodNullable<z.ZodString>;
    reason: z.ZodString;
    settledAt: z.ZodString;
}, z.core.$strip>;
export declare const MissionItemSchema: z.ZodObject<{
    ticket: z.ZodObject<{
        id: z.ZodString;
        title: z.ZodString;
        status: z.ZodEnum<{
            todo: "todo";
            done: "done";
            "in-progress": "in-progress";
            "in-review": "in-review";
        }>;
        epicId: z.ZodString;
        repository: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>;
    wave: z.ZodNumber;
    repository: z.ZodNullable<z.ZodString>;
    clonePath: z.ZodNullable<z.ZodString>;
    action: z.ZodEnum<{
        merge: "merge";
        none: "none";
        start: "start";
        human: "human";
        remediate: "remediate";
        close: "close";
        wait: "wait";
    }>;
    pr: z.ZodNullable<z.ZodObject<{
        number: z.ZodNumber;
        url: z.ZodString;
        state: z.ZodEnum<{
            open: "open";
            merged: "merged";
            closed: "closed";
        }>;
        isDraft: z.ZodBoolean;
        headSha: z.ZodString;
        baseRefName: z.ZodString;
    }, z.core.$strip>>;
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
            "policy-ready": "policy-ready";
            "ready-to-start": "ready-to-start";
            "ticket-done": "ticket-done";
            "no-open-pr": "no-open-pr";
            "in-review-without-pr": "in-review-without-pr";
            "external-blocker": "external-blocker";
            "epic-not-in-flight": "epic-not-in-flight";
            "waiting-on-blocker": "waiting-on-blocker";
            "merged-pending-close": "merged-pending-close";
            "wip-limit": "wip-limit";
            "repository-unset": "repository-unset";
            "repository-no-clone": "repository-no-clone";
            "repository-ambiguous-clone": "repository-ambiguous-clone";
        }>;
        detail: z.ZodString;
    }, z.core.$strip>>;
    excludedBy: z.ZodNullable<z.ZodEnum<{
        subset: "subset";
        settled: "settled";
    }>>;
}, z.core.$strip>;
export declare const MissionRepositorySchema: z.ZodObject<{
    repository: z.ZodString;
    clonePath: z.ZodNullable<z.ZodString>;
    signals: z.ZodEnum<{
        available: "available";
        failed: "failed";
        unconfigured: "unconfigured";
        unread: "unread";
    }>;
    policyMode: z.ZodNullable<z.ZodDefault<z.ZodEnum<{
        never: "never";
        "when-ready": "when-ready";
    }>>>;
    warning: z.ZodNullable<z.ZodString>;
}, z.core.$strip>;
export declare const MissionCrossEpicEdgeSchema: z.ZodObject<{
    ticket: z.ZodString;
    ticketEpic: z.ZodString;
    blockedBy: z.ZodString;
    blockerEpic: z.ZodNullable<z.ZodString>;
    justification: z.ZodNullable<z.ZodString>;
}, z.core.$strip>;
export declare const MissionRunViewSchema: z.ZodObject<{
    goAhead: z.ZodObject<{
        givenAt: z.ZodString;
        trustedLogins: z.ZodArray<z.ZodString>;
        baseBranch: z.ZodNullable<z.ZodString>;
        bases: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
        subset: z.ZodNullable<z.ZodArray<z.ZodString>>;
    }, z.core.$strip>;
    settled: z.ZodArray<z.ZodObject<{
        ticket: z.ZodString;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            start: "start";
            human: "human";
            remediate: "remediate";
            close: "close";
            wait: "wait";
        }>;
        headSha: z.ZodNullable<z.ZodString>;
        reason: z.ZodString;
        settledAt: z.ZodString;
        holds: z.ZodBoolean;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const MissionStatusSchema: z.ZodObject<{
    v: z.ZodLiteral<1>;
    scope: z.ZodObject<{
        kind: z.ZodEnum<{
            epic: "epic";
            initiative: "initiative";
        }>;
        id: z.ZodString;
        title: z.ZodString;
    }, z.core.$strip>;
    epicInFlight: z.ZodNullable<z.ZodString>;
    complete: z.ZodBoolean;
    next: z.ZodArray<z.ZodEnum<{
        merge: "merge";
        start: "start";
        remediate: "remediate";
        close: "close";
    }>>;
    counts: z.ZodObject<{
        startable: z.ZodNumber;
        inFlight: z.ZodNumber;
        mergeable: z.ZodNumber;
        awaitingHuman: z.ZodNumber;
        blocked: z.ZodNumber;
        done: z.ZodNumber;
    }, z.core.$strip>;
    startable: z.ZodArray<z.ZodObject<{
        ticket: z.ZodObject<{
            id: z.ZodString;
            title: z.ZodString;
            status: z.ZodEnum<{
                todo: "todo";
                done: "done";
                "in-progress": "in-progress";
                "in-review": "in-review";
            }>;
            epicId: z.ZodString;
            repository: z.ZodNullable<z.ZodString>;
        }, z.core.$strip>;
        wave: z.ZodNumber;
        repository: z.ZodNullable<z.ZodString>;
        clonePath: z.ZodNullable<z.ZodString>;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            start: "start";
            human: "human";
            remediate: "remediate";
            close: "close";
            wait: "wait";
        }>;
        pr: z.ZodNullable<z.ZodObject<{
            number: z.ZodNumber;
            url: z.ZodString;
            state: z.ZodEnum<{
                open: "open";
                merged: "merged";
                closed: "closed";
            }>;
            isDraft: z.ZodBoolean;
            headSha: z.ZodString;
            baseRefName: z.ZodString;
        }, z.core.$strip>>;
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
                "policy-ready": "policy-ready";
                "ready-to-start": "ready-to-start";
                "ticket-done": "ticket-done";
                "no-open-pr": "no-open-pr";
                "in-review-without-pr": "in-review-without-pr";
                "external-blocker": "external-blocker";
                "epic-not-in-flight": "epic-not-in-flight";
                "waiting-on-blocker": "waiting-on-blocker";
                "merged-pending-close": "merged-pending-close";
                "wip-limit": "wip-limit";
                "repository-unset": "repository-unset";
                "repository-no-clone": "repository-no-clone";
                "repository-ambiguous-clone": "repository-ambiguous-clone";
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
        excludedBy: z.ZodNullable<z.ZodEnum<{
            subset: "subset";
            settled: "settled";
        }>>;
    }, z.core.$strip>>;
    inFlight: z.ZodArray<z.ZodObject<{
        ticket: z.ZodObject<{
            id: z.ZodString;
            title: z.ZodString;
            status: z.ZodEnum<{
                todo: "todo";
                done: "done";
                "in-progress": "in-progress";
                "in-review": "in-review";
            }>;
            epicId: z.ZodString;
            repository: z.ZodNullable<z.ZodString>;
        }, z.core.$strip>;
        wave: z.ZodNumber;
        repository: z.ZodNullable<z.ZodString>;
        clonePath: z.ZodNullable<z.ZodString>;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            start: "start";
            human: "human";
            remediate: "remediate";
            close: "close";
            wait: "wait";
        }>;
        pr: z.ZodNullable<z.ZodObject<{
            number: z.ZodNumber;
            url: z.ZodString;
            state: z.ZodEnum<{
                open: "open";
                merged: "merged";
                closed: "closed";
            }>;
            isDraft: z.ZodBoolean;
            headSha: z.ZodString;
            baseRefName: z.ZodString;
        }, z.core.$strip>>;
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
                "policy-ready": "policy-ready";
                "ready-to-start": "ready-to-start";
                "ticket-done": "ticket-done";
                "no-open-pr": "no-open-pr";
                "in-review-without-pr": "in-review-without-pr";
                "external-blocker": "external-blocker";
                "epic-not-in-flight": "epic-not-in-flight";
                "waiting-on-blocker": "waiting-on-blocker";
                "merged-pending-close": "merged-pending-close";
                "wip-limit": "wip-limit";
                "repository-unset": "repository-unset";
                "repository-no-clone": "repository-no-clone";
                "repository-ambiguous-clone": "repository-ambiguous-clone";
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
        excludedBy: z.ZodNullable<z.ZodEnum<{
            subset: "subset";
            settled: "settled";
        }>>;
    }, z.core.$strip>>;
    mergeable: z.ZodArray<z.ZodObject<{
        ticket: z.ZodObject<{
            id: z.ZodString;
            title: z.ZodString;
            status: z.ZodEnum<{
                todo: "todo";
                done: "done";
                "in-progress": "in-progress";
                "in-review": "in-review";
            }>;
            epicId: z.ZodString;
            repository: z.ZodNullable<z.ZodString>;
        }, z.core.$strip>;
        wave: z.ZodNumber;
        repository: z.ZodNullable<z.ZodString>;
        clonePath: z.ZodNullable<z.ZodString>;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            start: "start";
            human: "human";
            remediate: "remediate";
            close: "close";
            wait: "wait";
        }>;
        pr: z.ZodNullable<z.ZodObject<{
            number: z.ZodNumber;
            url: z.ZodString;
            state: z.ZodEnum<{
                open: "open";
                merged: "merged";
                closed: "closed";
            }>;
            isDraft: z.ZodBoolean;
            headSha: z.ZodString;
            baseRefName: z.ZodString;
        }, z.core.$strip>>;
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
                "policy-ready": "policy-ready";
                "ready-to-start": "ready-to-start";
                "ticket-done": "ticket-done";
                "no-open-pr": "no-open-pr";
                "in-review-without-pr": "in-review-without-pr";
                "external-blocker": "external-blocker";
                "epic-not-in-flight": "epic-not-in-flight";
                "waiting-on-blocker": "waiting-on-blocker";
                "merged-pending-close": "merged-pending-close";
                "wip-limit": "wip-limit";
                "repository-unset": "repository-unset";
                "repository-no-clone": "repository-no-clone";
                "repository-ambiguous-clone": "repository-ambiguous-clone";
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
        excludedBy: z.ZodNullable<z.ZodEnum<{
            subset: "subset";
            settled: "settled";
        }>>;
    }, z.core.$strip>>;
    awaitingHuman: z.ZodArray<z.ZodObject<{
        ticket: z.ZodObject<{
            id: z.ZodString;
            title: z.ZodString;
            status: z.ZodEnum<{
                todo: "todo";
                done: "done";
                "in-progress": "in-progress";
                "in-review": "in-review";
            }>;
            epicId: z.ZodString;
            repository: z.ZodNullable<z.ZodString>;
        }, z.core.$strip>;
        wave: z.ZodNumber;
        repository: z.ZodNullable<z.ZodString>;
        clonePath: z.ZodNullable<z.ZodString>;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            start: "start";
            human: "human";
            remediate: "remediate";
            close: "close";
            wait: "wait";
        }>;
        pr: z.ZodNullable<z.ZodObject<{
            number: z.ZodNumber;
            url: z.ZodString;
            state: z.ZodEnum<{
                open: "open";
                merged: "merged";
                closed: "closed";
            }>;
            isDraft: z.ZodBoolean;
            headSha: z.ZodString;
            baseRefName: z.ZodString;
        }, z.core.$strip>>;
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
                "policy-ready": "policy-ready";
                "ready-to-start": "ready-to-start";
                "ticket-done": "ticket-done";
                "no-open-pr": "no-open-pr";
                "in-review-without-pr": "in-review-without-pr";
                "external-blocker": "external-blocker";
                "epic-not-in-flight": "epic-not-in-flight";
                "waiting-on-blocker": "waiting-on-blocker";
                "merged-pending-close": "merged-pending-close";
                "wip-limit": "wip-limit";
                "repository-unset": "repository-unset";
                "repository-no-clone": "repository-no-clone";
                "repository-ambiguous-clone": "repository-ambiguous-clone";
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
        excludedBy: z.ZodNullable<z.ZodEnum<{
            subset: "subset";
            settled: "settled";
        }>>;
    }, z.core.$strip>>;
    blocked: z.ZodArray<z.ZodObject<{
        ticket: z.ZodObject<{
            id: z.ZodString;
            title: z.ZodString;
            status: z.ZodEnum<{
                todo: "todo";
                done: "done";
                "in-progress": "in-progress";
                "in-review": "in-review";
            }>;
            epicId: z.ZodString;
            repository: z.ZodNullable<z.ZodString>;
        }, z.core.$strip>;
        wave: z.ZodNumber;
        repository: z.ZodNullable<z.ZodString>;
        clonePath: z.ZodNullable<z.ZodString>;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            start: "start";
            human: "human";
            remediate: "remediate";
            close: "close";
            wait: "wait";
        }>;
        pr: z.ZodNullable<z.ZodObject<{
            number: z.ZodNumber;
            url: z.ZodString;
            state: z.ZodEnum<{
                open: "open";
                merged: "merged";
                closed: "closed";
            }>;
            isDraft: z.ZodBoolean;
            headSha: z.ZodString;
            baseRefName: z.ZodString;
        }, z.core.$strip>>;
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
                "policy-ready": "policy-ready";
                "ready-to-start": "ready-to-start";
                "ticket-done": "ticket-done";
                "no-open-pr": "no-open-pr";
                "in-review-without-pr": "in-review-without-pr";
                "external-blocker": "external-blocker";
                "epic-not-in-flight": "epic-not-in-flight";
                "waiting-on-blocker": "waiting-on-blocker";
                "merged-pending-close": "merged-pending-close";
                "wip-limit": "wip-limit";
                "repository-unset": "repository-unset";
                "repository-no-clone": "repository-no-clone";
                "repository-ambiguous-clone": "repository-ambiguous-clone";
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
        excludedBy: z.ZodNullable<z.ZodEnum<{
            subset: "subset";
            settled: "settled";
        }>>;
    }, z.core.$strip>>;
    done: z.ZodArray<z.ZodObject<{
        ticket: z.ZodObject<{
            id: z.ZodString;
            title: z.ZodString;
            status: z.ZodEnum<{
                todo: "todo";
                done: "done";
                "in-progress": "in-progress";
                "in-review": "in-review";
            }>;
            epicId: z.ZodString;
            repository: z.ZodNullable<z.ZodString>;
        }, z.core.$strip>;
        wave: z.ZodNumber;
        repository: z.ZodNullable<z.ZodString>;
        clonePath: z.ZodNullable<z.ZodString>;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            start: "start";
            human: "human";
            remediate: "remediate";
            close: "close";
            wait: "wait";
        }>;
        pr: z.ZodNullable<z.ZodObject<{
            number: z.ZodNumber;
            url: z.ZodString;
            state: z.ZodEnum<{
                open: "open";
                merged: "merged";
                closed: "closed";
            }>;
            isDraft: z.ZodBoolean;
            headSha: z.ZodString;
            baseRefName: z.ZodString;
        }, z.core.$strip>>;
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
                "policy-ready": "policy-ready";
                "ready-to-start": "ready-to-start";
                "ticket-done": "ticket-done";
                "no-open-pr": "no-open-pr";
                "in-review-without-pr": "in-review-without-pr";
                "external-blocker": "external-blocker";
                "epic-not-in-flight": "epic-not-in-flight";
                "waiting-on-blocker": "waiting-on-blocker";
                "merged-pending-close": "merged-pending-close";
                "wip-limit": "wip-limit";
                "repository-unset": "repository-unset";
                "repository-no-clone": "repository-no-clone";
                "repository-ambiguous-clone": "repository-ambiguous-clone";
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
        excludedBy: z.ZodNullable<z.ZodEnum<{
            subset: "subset";
            settled: "settled";
        }>>;
    }, z.core.$strip>>;
    cycles: z.ZodArray<z.ZodArray<z.ZodString>>;
    crossEpicEdges: z.ZodArray<z.ZodObject<{
        ticket: z.ZodString;
        ticketEpic: z.ZodString;
        blockedBy: z.ZodString;
        blockerEpic: z.ZodNullable<z.ZodString>;
        justification: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>>;
    repositories: z.ZodArray<z.ZodObject<{
        repository: z.ZodString;
        clonePath: z.ZodNullable<z.ZodString>;
        signals: z.ZodEnum<{
            available: "available";
            failed: "failed";
            unconfigured: "unconfigured";
            unread: "unread";
        }>;
        policyMode: z.ZodNullable<z.ZodDefault<z.ZodEnum<{
            never: "never";
            "when-ready": "when-ready";
        }>>>;
        warning: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>>;
    warnings: z.ZodArray<z.ZodString>;
    run: z.ZodNullable<z.ZodObject<{
        goAhead: z.ZodObject<{
            givenAt: z.ZodString;
            trustedLogins: z.ZodArray<z.ZodString>;
            baseBranch: z.ZodNullable<z.ZodString>;
            bases: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodString>>;
            subset: z.ZodNullable<z.ZodArray<z.ZodString>>;
        }, z.core.$strip>;
        settled: z.ZodArray<z.ZodObject<{
            ticket: z.ZodString;
            action: z.ZodEnum<{
                merge: "merge";
                none: "none";
                start: "start";
                human: "human";
                remediate: "remediate";
                close: "close";
                wait: "wait";
            }>;
            headSha: z.ZodNullable<z.ZodString>;
            reason: z.ZodString;
            settledAt: z.ZodString;
            holds: z.ZodBoolean;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
}, z.core.$strip>;
export type MissionAction = z.infer<typeof MissionActionSchema>;
export type MissionReasonCode = z.infer<typeof MissionReasonCodeSchema>;
export type MissionItem = z.infer<typeof MissionItemSchema>;
export type MissionStatus = z.infer<typeof MissionStatusSchema>;
export type MissionGoAhead = z.infer<typeof MissionGoAheadSchema>;
export type MissionSettledItem = z.infer<typeof MissionSettledItemSchema>;
export type MissionRepository = z.infer<typeof MissionRepositorySchema>;
export type MissionRunView = z.infer<typeof MissionRunViewSchema>;
