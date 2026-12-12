import { z } from 'zod';
import { type MergeDecision } from '../../pr/merge-policy/merge-policy.schema.js';
import type { MergePolicySource } from '../../pr/merge-policy/repository-merge-policy-source.js';
import type { PullRequestHost } from '../../pr/pull-request-host/pull-request-host.js';
import type { MissionPullRequest, PullRequestSignalsState } from './mission-classifier.js';
import type { MissionRepository } from '@good-ground-collective/agentic-communication-standards';
declare const PropsSchema: z.ZodObject<{
    getPrHost: z.ZodOptional<z.ZodCustom<() => PullRequestHost, () => PullRequestHost>>;
    getPrHostFor: z.ZodOptional<z.ZodCustom<(repository: string) => PullRequestHost, (repository: string) => PullRequestHost>>;
    getMergePolicySource: z.ZodCustom<(cwd: string, defaultBranch: string) => MergePolicySource, (cwd: string, defaultBranch: string) => MergePolicySource>;
    repository: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type RepositoryPullRequestReaderProps = z.input<typeof PropsSchema>;
export interface RepositoryReadout {
    prs: MissionPullRequest[];
    decisions: Record<string, MergeDecision>;
    state: PullRequestSignalsState;
    summary: MissionRepository | null;
    warnings: string[];
}
export interface RepositoryReadRequest {
    /** Null reads the launch repository for a mission that names none. */
    repository: string | null;
    clonePath: string;
    ticketIds: string[];
}
/**
 * Reads one repository's pull request signals, default branch and merge policy. The policy comes from the
 * repository's own clone and only counts when that clone's `origin` is the repository; a failed read
 * degrades to a state and a warning that name the repository, never to a throw.
 */
export declare class RepositoryPullRequestReader {
    private readonly props;
    private readonly evaluator;
    private readonly hosts;
    constructor(props: RepositoryPullRequestReaderProps);
    read(request: RepositoryReadRequest): Promise<RepositoryReadout>;
    private pinToRepository;
    private decide;
    private unavailable;
    private summary;
    private prefixWithRepository;
    private describe;
}
export {};
