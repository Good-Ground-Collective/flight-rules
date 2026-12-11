import { z } from 'zod';
import type { PullRequestHost } from '../../pr/pull-request-host/pull-request-host.js';
import type { TaskTracker } from '../task-tracker/task-tracker.js';
import type { MissionRun } from '../mission-run/mission-run.schema.js';
import { type MissionClassifierInput, type MissionTicket } from './mission-classifier.js';
import type { MissionStatus } from './mission-status.schema.js';
declare const PropsSchema: z.ZodObject<{
    getTracker: z.ZodCustom<() => TaskTracker, () => TaskTracker>;
    getPrHost: z.ZodOptional<z.ZodCustom<() => PullRequestHost, () => PullRequestHost>>;
    getConfig: z.ZodOptional<z.ZodCustom<() => {
        inProgressStatus?: string | undefined;
        inReviewStatus?: string | undefined;
        verificationStatus?: string | undefined;
        doneStatus?: string | undefined;
        maxTicketsInFlight?: number | undefined;
    }, () => {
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
    tickets: MissionTicket[];
    plan: MissionClassifierInput['plan'];
    /** The stored run for this scope in this checkout, if one was started. */
    run?: MissionRun | null;
}
export interface MissionStatusReader {
    read(scope: MissionScope): Promise<MissionStatus>;
}
/**
 * Gathers what the classifier cannot fetch itself: the status of blockers outside the mission, pull request
 * signals, and the merge policy read from the default branch. Missing pull request data never stops a status;
 * it degrades to a warning and the affected tickets wait.
 */
export declare class TrackerMissionStatusReader implements MissionStatusReader {
    private readonly props;
    constructor(props: MissionStatusReaderProps);
    read(scope: MissionScope): Promise<MissionStatus>;
    private externalBlockerStatus;
    private readPullRequests;
    private decide;
    private describe;
}
export {};
