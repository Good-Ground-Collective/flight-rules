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
/** Highest wave an item reports. */
export declare const missionWaveLimit = 1000;
export declare const MissionActionSchema: z.ZodEnum<{
    merge: "merge";
    none: "none";
    human: "human";
    start: "start";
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
    "checks-pending": "checks-pending";
    "checks-failed": "checks-failed";
    "checks-truncated": "checks-truncated";
    "unresolved-threads": "unresolved-threads";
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
}>;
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
    }, z.core.$strip>;
    wave: z.ZodNumber;
    action: z.ZodEnum<{
        merge: "merge";
        none: "none";
        human: "human";
        start: "start";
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
            "checks-pending": "checks-pending";
            "checks-failed": "checks-failed";
            "checks-truncated": "checks-truncated";
            "unresolved-threads": "unresolved-threads";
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
        }>;
        detail: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const MissionCrossEpicEdgeSchema: z.ZodObject<{
    ticket: z.ZodString;
    ticketEpic: z.ZodString;
    blockedBy: z.ZodString;
    blockerEpic: z.ZodNullable<z.ZodString>;
    justification: z.ZodNullable<z.ZodString>;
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
        }, z.core.$strip>;
        wave: z.ZodNumber;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            human: "human";
            start: "start";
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
                "checks-pending": "checks-pending";
                "checks-failed": "checks-failed";
                "checks-truncated": "checks-truncated";
                "unresolved-threads": "unresolved-threads";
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
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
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
        }, z.core.$strip>;
        wave: z.ZodNumber;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            human: "human";
            start: "start";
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
                "checks-pending": "checks-pending";
                "checks-failed": "checks-failed";
                "checks-truncated": "checks-truncated";
                "unresolved-threads": "unresolved-threads";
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
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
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
        }, z.core.$strip>;
        wave: z.ZodNumber;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            human: "human";
            start: "start";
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
                "checks-pending": "checks-pending";
                "checks-failed": "checks-failed";
                "checks-truncated": "checks-truncated";
                "unresolved-threads": "unresolved-threads";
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
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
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
        }, z.core.$strip>;
        wave: z.ZodNumber;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            human: "human";
            start: "start";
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
                "checks-pending": "checks-pending";
                "checks-failed": "checks-failed";
                "checks-truncated": "checks-truncated";
                "unresolved-threads": "unresolved-threads";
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
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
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
        }, z.core.$strip>;
        wave: z.ZodNumber;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            human: "human";
            start: "start";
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
                "checks-pending": "checks-pending";
                "checks-failed": "checks-failed";
                "checks-truncated": "checks-truncated";
                "unresolved-threads": "unresolved-threads";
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
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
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
        }, z.core.$strip>;
        wave: z.ZodNumber;
        action: z.ZodEnum<{
            merge: "merge";
            none: "none";
            human: "human";
            start: "start";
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
                "checks-pending": "checks-pending";
                "checks-failed": "checks-failed";
                "checks-truncated": "checks-truncated";
                "unresolved-threads": "unresolved-threads";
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
            }>;
            detail: z.ZodString;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    cycles: z.ZodArray<z.ZodArray<z.ZodString>>;
    crossEpicEdges: z.ZodArray<z.ZodObject<{
        ticket: z.ZodString;
        ticketEpic: z.ZodString;
        blockedBy: z.ZodString;
        blockerEpic: z.ZodNullable<z.ZodString>;
        justification: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>>;
    warnings: z.ZodArray<z.ZodString>;
}, z.core.$strip>;
export type MissionAction = z.infer<typeof MissionActionSchema>;
export type MissionReasonCode = z.infer<typeof MissionReasonCodeSchema>;
export type MissionItem = z.infer<typeof MissionItemSchema>;
export type MissionStatus = z.infer<typeof MissionStatusSchema>;
