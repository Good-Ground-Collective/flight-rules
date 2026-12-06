import type { MergeDecision } from '../../pr/merge-policy/merge-policy.schema.js';
import type { PullRequestSignals } from '../../pr/pull-request-host/pull-request-signals.schema.js';
import { type TicketStatusClassifierProps } from '../ticket-status/ticket-status-classifier.js';
import type { DependencyPlan } from '../dependency-planner/dependency-planner.js';
import { type MissionStatus } from './mission-status.schema.js';
type CrossEpicEdge = MissionStatus['crossEpicEdges'][number];
export interface MissionTicket {
    id: string;
    title: string;
    /** The tracker's own status string; the classifier normalizes it. */
    status: string;
    epicId: string;
    /** Ids this ticket is blocked by, in or out of the scope. */
    blockedBy: string[];
}
/** Whether pull request signals were read for this mission. */
export type PullRequestSignalsState = 'available' | 'unconfigured' | 'failed';
export interface MissionClassifierInput {
    scope: {
        kind: 'epic' | 'initiative';
        id: string;
        title: string;
    };
    /** Epic ids in the order the mission works them. */
    epicOrder: string[];
    plan: Pick<DependencyPlan, 'waves'> & {
        crossEpicEdges: CrossEpicEdge[];
        warnings: string[];
    };
    tickets: MissionTicket[];
    /** Status of every blocker outside the scope; a blocker missing here counts as open. */
    externalBlockerStatus: Record<string, 'done' | 'open'>;
    prs: PullRequestSignals[];
    /** Merge decision per pull request number. */
    decisions: Record<number, MergeDecision>;
    /**
     * `failed` when the host was configured but its read failed, so no ticket is judged by a missing PR;
     * `unconfigured` when there is no host, so open tickets wait but `todo` ones may still start. Defaults to `available`.
     */
    prSignals?: PullRequestSignalsState;
}
/**
 * Puts every ticket of a mission in exactly one bucket with one action and coded reasons.
 * Pure: it reads only its input, so a hook and an orchestrator that share it always agree.
 */
export declare class MissionClassifier {
    private readonly statuses;
    constructor(props?: TicketStatusClassifierProps);
    classify(input: MissionClassifierInput): MissionStatus;
    private decide;
    /** Any human-cleared reason means a person decides; else any fixable reason means remediate; else waiting will clear it. */
    private actionFor;
    /** An open pull request beats a merged one, then the highest number wins; closed ones never count. */
    private pickPullRequest;
    /** The earliest epic with a started-but-open ticket, else the first epic with an open ticket. */
    private epicInFlight;
    /** Tarjan's strongly connected components over blocked-by edges among open tickets; keeps real cycles only. */
    private cycles;
    private bucketFor;
    /** Numeric when both ids are all digits, else lexical, so Jira keys sort stably. */
    private compareIds;
    private fit;
    private limitWarnings;
}
export {};
