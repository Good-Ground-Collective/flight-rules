import { z } from "zod";
import type { CloneLocator } from "../git/clone-locator/clone-locator.js";
import type { MergePolicySource } from "../pr/merge-policy/repository-merge-policy-source.js";
import type { PullRequestHost } from "../pr/pull-request-host/pull-request-host.js";
import type { Config } from "../shared/config.js";
import { PullRequestHostUnavailableError } from "../tasks/review-plan/review-plan-errors.js";
import { type TaskTracker } from "../tasks/task-tracker/task-tracker.js";
import { TrackerDependencyPlanSchema } from "./tracker-dependency-plan.schema.js";
import { MissionRunStore } from "../tasks/mission-run/mission-run-store.js";
import { GitRepositoryRootFinder } from "../hooks/mission-marker/repository-root-finder.js";
import type { OperationDescriptor } from "./operation-registry.js";
import { type OperationRegistry } from "./operation-registry.js";
declare const propsSchema: z.ZodObject<{
    getTracker: z.ZodCustom<() => TaskTracker, () => TaskTracker>;
    getPrHost: z.ZodOptional<z.ZodCustom<() => PullRequestHost, () => PullRequestHost>>;
    getPrHostFor: z.ZodOptional<z.ZodCustom<(repository: string) => PullRequestHost, (repository: string) => PullRequestHost>>;
    getCloneLocator: z.ZodOptional<z.ZodCustom<() => CloneLocator, () => CloneLocator>>;
    getMergePolicySource: z.ZodOptional<z.ZodCustom<(cwd: string, defaultBranch: string) => MergePolicySource, (cwd: string, defaultBranch: string) => MergePolicySource>>;
    getConfig: z.ZodOptional<z.ZodCustom<() => Pick<Config, "repo" | "inProgressStatus" | "inReviewStatus" | "verificationStatus" | "doneStatus" | "maxTicketsInFlight">, () => Pick<Config, "repo" | "inProgressStatus" | "inReviewStatus" | "verificationStatus" | "doneStatus" | "maxTicketsInFlight">>>;
    getTrackerIdentity: z.ZodOptional<z.ZodCustom<() => string, () => string>>;
    cwd: z.ZodDefault<z.ZodString>;
    missionRuns: z.ZodDefault<z.ZodInstanceOf<MissionRunStore>>;
    repositoryRoots: z.ZodDefault<z.ZodInstanceOf<GitRepositoryRootFinder>>;
}, z.core.$strip>;
export declare const TrackerReviewPlanSchema: z.ZodObject<{
    epic: z.ZodOptional<z.ZodObject<{
        id: z.ZodString;
        title: z.ZodString;
    }, z.core.$strip>>;
    initiative: z.ZodOptional<z.ZodObject<{
        id: z.ZodString;
        title: z.ZodString;
    }, z.core.$strip>>;
    defaultBranch: z.ZodString;
    route: z.ZodEnum<{
        simple: "simple";
        complex: "complex";
        incomplete: "incomplete";
    }>;
    reasons: z.ZodArray<z.ZodString>;
    missing: z.ZodArray<z.ZodString>;
    blocked: z.ZodArray<z.ZodObject<{
        ticketId: z.ZodString;
        title: z.ZodString;
        wave: z.ZodNumber;
        blockedBy: z.ZodArray<z.ZodString>;
        pr: z.ZodNullable<z.ZodObject<{
            number: z.ZodNumber;
            url: z.ZodString;
            headRefName: z.ZodString;
            baseRefName: z.ZodString;
        }, z.core.$strip>>;
    }, z.core.$strip>>;
    unblocksOnMerge: z.ZodArray<z.ZodString>;
    crossEpicEdges: z.ZodArray<z.ZodObject<{
        ticket: z.ZodString;
        ticketEpic: z.ZodString;
        blockedBy: z.ZodString;
        blockerEpic: z.ZodNullable<z.ZodString>;
        justification: z.ZodNullable<z.ZodString>;
    }, z.core.$strip>>;
    warnings: z.ZodArray<z.ZodString>;
    cycles: z.ZodArray<z.ZodString>;
}, z.core.$strip>;
export { TrackerDependencyPlanSchema };
export interface TrackerReadOperations {
    operations(): OperationDescriptor[];
}
/** Shares tracker reads and graph plans across Commander and programmatic hosts. */
export declare class DefaultTrackerReadOperations implements TrackerReadOperations {
    private readonly props;
    constructor(props: z.input<typeof propsSchema>);
    operations(): OperationDescriptor[];
    registry(): OperationRegistry;
    private descriptor;
    private getTicket;
    /** A read reports the body's problems and never fails on them: tickets that predate the formats must still load. */
    private getEpic;
    private getInitiative;
    private layeredValidation;
    private planEpic;
    private planInitiative;
    private missionStatus;
    private loadScope;
    private loadEpicScope;
    private loadInitiativeScope;
    private missionTickets;
    private reviewEpic;
    private reviewInitiative;
    private reviewPlan;
    private readOpenPullRequests;
    private plannerTickets;
    private statusNames;
}
export { PullRequestHostUnavailableError };
