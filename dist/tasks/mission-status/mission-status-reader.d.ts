import { z } from 'zod';
import type { CloneLocator } from '../../git/clone-locator/clone-locator.js';
import { type MergePolicySource } from '../../pr/merge-policy/repository-merge-policy-source.js';
import type { PullRequestHost } from '../../pr/pull-request-host/pull-request-host.js';
import type { TaskTracker } from '../task-tracker/task-tracker.js';
import type { MissionRun } from '../mission-run/mission-run.schema.js';
import { type MissionClassifierInput, type MissionEpic } from './mission-classifier.js';
import { type MissionScopeTicket } from './mission-repository-resolver.js';
import type { MissionSnapshot } from '@good-ground-collective/agentic-communication-standards';
declare const PropsSchema: z.ZodObject<{
    getTracker: z.ZodCustom<() => TaskTracker, () => TaskTracker>;
    getPrHost: z.ZodOptional<z.ZodCustom<() => PullRequestHost, () => PullRequestHost>>;
    getPrHostFor: z.ZodOptional<z.ZodCustom<(repository: string) => PullRequestHost, (repository: string) => PullRequestHost>>;
    getCloneLocator: z.ZodOptional<z.ZodCustom<() => CloneLocator, () => CloneLocator>>;
    getMergePolicySource: z.ZodDefault<z.ZodCustom<(cwd: string, defaultBranch: string) => MergePolicySource, (cwd: string, defaultBranch: string) => MergePolicySource>>;
    getConfig: z.ZodOptional<z.ZodCustom<() => {
        repo?: string | undefined;
        inProgressStatus?: string | undefined;
        inReviewStatus?: string | undefined;
        verificationStatus?: string | undefined;
        doneStatus?: string | undefined;
        maxTicketsInFlight?: number | undefined;
    }, () => {
        repo?: string | undefined;
        inProgressStatus?: string | undefined;
        inReviewStatus?: string | undefined;
        verificationStatus?: string | undefined;
        doneStatus?: string | undefined;
        maxTicketsInFlight?: number | undefined;
    }>>;
    cwd: z.ZodString;
}, z.core.$strip>;
export type MissionStatusReaderProps = z.input<typeof PropsSchema>;
/** A mission's scope after its epics were fetched and planned. */
export interface MissionScope {
    kind: 'epic' | 'initiative';
    id: string;
    title: string;
    epicOrder: string[];
    tickets: MissionScopeTicket[];
    epics?: MissionEpic[];
    plan: MissionClassifierInput['plan'];
    plannedWaves?: MissionClassifierInput['plannedWaves'];
    /** The stored run for this scope in this checkout, if one was started. */
    run?: MissionRun | null;
}
export interface MissionStatusReader {
    read(scope: MissionScope): Promise<MissionSnapshot>;
}
/**
 * Gathers what the classifier cannot fetch itself: the status of blockers outside the mission and, for each
 * repository the open tickets belong to, its pull request signals and the merge policy read from its own clone's
 * default branch. Repositories are read concurrently. Missing pull request data never stops a status; it
 * degrades to a warning naming the repository and only that repository's tickets wait.
 */
export declare class TrackerMissionStatusReader implements MissionStatusReader {
    private readonly props;
    constructor(props: MissionStatusReaderProps);
    read(scope: MissionScope): Promise<MissionSnapshot>;
    private externalBlockerStatus;
    private readRepositories;
    private signalsByRepository;
    private summaries;
    private describe;
}
export {};
