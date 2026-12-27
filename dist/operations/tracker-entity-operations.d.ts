import { z } from "zod";
import { type TaskTracker } from "../tasks/task-tracker/task-tracker.js";
import type { OperationDescriptor } from "./operation-registry.js";
import { type OperationAccessPolicy, type OperationRegistry } from "./operation-registry.js";
import type { CloneLocator } from "../git/clone-locator/clone-locator.js";
import type { MergePolicySource } from "../pr/merge-policy/repository-merge-policy-source.js";
import type { PullRequestHost } from "../pr/pull-request-host/pull-request-host.js";
import type { Config } from "../shared/config.js";
declare const propsSchema: z.ZodObject<{
    getTracker: z.ZodCustom<() => TaskTracker, () => TaskTracker>;
    getPrHost: z.ZodOptional<z.ZodCustom<() => PullRequestHost, () => PullRequestHost>>;
    getPrHostFor: z.ZodOptional<z.ZodCustom<(repository: string) => PullRequestHost, (repository: string) => PullRequestHost>>;
    getCloneLocator: z.ZodOptional<z.ZodCustom<() => CloneLocator, () => CloneLocator>>;
    getMergePolicySource: z.ZodOptional<z.ZodCustom<(cwd: string, defaultBranch: string) => MergePolicySource, (cwd: string, defaultBranch: string) => MergePolicySource>>;
    getConfig: z.ZodOptional<z.ZodCustom<() => Pick<Config, "repo" | "inProgressStatus" | "inReviewStatus" | "verificationStatus" | "doneStatus" | "maxTicketsInFlight">, () => Pick<Config, "repo" | "inProgressStatus" | "inReviewStatus" | "verificationStatus" | "doneStatus" | "maxTicketsInFlight">>>;
    getTrackerIdentity: z.ZodOptional<z.ZodCustom<() => string, () => string>>;
    cwd: z.ZodString;
    trustedRoots: z.ZodDefault<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
export interface TrackerEntityOperations {
    operations(): OperationDescriptor[];
    registry(policy?: OperationAccessPolicy): OperationRegistry;
}
/** Shares guarded tracker entity writes across CLI, MCP, and SDK callers. */
export declare class DefaultTrackerEntityOperations implements TrackerEntityOperations {
    private readonly props;
    private readonly roots;
    constructor(props: z.input<typeof propsSchema>);
    operations(): OperationDescriptor[];
    registry(policy?: OperationAccessPolicy): OperationRegistry;
    private descriptor;
    private createEpic;
    private createInitiative;
    /** Refuses an epic or initiative body that must not be written, and records the requested sandbox in its metadata. */
    private validatedParent;
    private createParent;
    private editParent;
    private editParentSandbox;
    /** A malformed block yields no metadata because body validation reports it separately. */
    private llmContextMetadata;
    /** The sandbox the body's block states, known or not; a malformed block states none. */
    private llmContextStoredSandbox;
    private disagreement;
    private assertRepositoryAgrees;
    private assertSandboxAgrees;
    /** A create refuses an unknown sandbox in the body, which a read would silently take as unmarked. */
    private assertSandboxWritable;
    private createTicket;
    private editTicket;
    private partialResult;
    private editTicketBody;
    private createTdd;
    private partialTddCreate;
    private trustedSpecs;
    private commentOnTdd;
    private editTdd;
    private updateTdd;
    private partialTddEdit;
    /**
     * Epics and initiatives are layered bodies; a ticket's format follows its metadata kind,
     * then a Bug issue type, then a leading `## Symptom`.
     */
    private ticketBodyFormat;
    private assertBodyFormat;
    private assertPortable;
    private trustedFilePath;
}
export {};
