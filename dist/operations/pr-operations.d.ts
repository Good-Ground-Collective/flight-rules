import { z } from "zod";
import { type MergePolicySource } from "../pr/merge-policy/repository-merge-policy-source.js";
import type { PullRequestHost } from "../pr/pull-request-host/pull-request-host.js";
import { type TicketLifecycleAdvancer } from "../tasks/ticket-lifecycle/ticket-lifecycle-advancer.js";
import type { OperationDescriptor } from "./operation-registry.js";
import type { GitIdentity } from "../github-app/github-app-identity/git-identity.schema.js";
declare const propsSchema: z.ZodObject<{
    cwd: z.ZodString;
    getHost: z.ZodCustom<() => PullRequestHost, () => PullRequestHost>;
    getMergePolicySource: z.ZodOptional<z.ZodCustom<(defaultBranch: string) => MergePolicySource, (defaultBranch: string) => MergePolicySource>>;
    getMergeCoAuthor: z.ZodOptional<z.ZodCustom<() => GitIdentity | undefined, () => GitIdentity | undefined>>;
    getAdvancer: z.ZodOptional<z.ZodCustom<() => TicketLifecycleAdvancer, () => TicketLifecycleAdvancer>>;
}, z.core.$strict>;
export interface PrOperations {
    operations(): OperationDescriptor[];
}
export declare class PullRequestAttachmentPathError extends Error {
    name: string;
}
/** Shares pull-request behavior between CLI and operation transports, binding file access to launch cwd. */
export declare class DefaultPrOperations implements PrOperations {
    private readonly cwd;
    private readonly launchRoot;
    private readonly launchDevice;
    private readonly launchInode;
    private readonly getHost;
    private readonly getMergePolicySource;
    private readonly evaluator;
    private readonly getAdvancer;
    private readonly getMergeCoAuthor;
    constructor(props: z.input<typeof propsSchema>);
    operations(): OperationDescriptor[];
    private mergeBody;
    private carriedCoAuthors;
    private advanceTicket;
    private evaluate;
    /** A policy read from a different repository than the PR's (a fork as `origin`, say) cannot authorize the merge. */
    private pinToPullRequestRepository;
    private descriptor;
    private validateAttachments;
    private requireOriginalLaunchDirectory;
}
export {};
