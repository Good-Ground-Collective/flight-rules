import type { MergeDecision } from '../../pr/merge-policy/merge-policy.schema.js';
import type { PullRequestSignals } from '../../pr/pull-request-host/pull-request-signals.schema.js';
import { type TicketStatusClassifierProps } from '../ticket-status/ticket-status-classifier.js';
import type { DependencyPlan } from '../dependency-planner/dependency-planner.js';
import type { MissionRun } from '../mission-run/mission-run.schema.js';
import { type MissionRepository, type MissionSnapshot } from '@good-ground-collective/agentic-communication-standards';
type CrossEpicEdge = MissionSnapshot['crossEpicEdges'][number];
export interface MissionTicket {
    id: string;
    title: string;
    /** The tracker's own status string; the classifier normalizes it. */
    status: string;
    epicId: string;
    /** Repository (`owner/repo`) the ticket's work belongs in; null when unset or malformed. */
    repository: string | null;
    /** Ids this ticket is blocked by, in or out of the scope. */
    blockedBy: string[];
    /** Where the ticket's work lives once resolved: its own repository, else config `repo` when the mission is not mixed. Null when unresolved. */
    resolvedRepository: string | null;
    /** Only set on open tickets. */
    repositoryProblem: MissionRepositoryProblem | null;
    /** Empty when the ticket is done or unresolved; more than one entry only with `ambiguous-clone`. */
    clonePaths: string[];
    /** Why the clone locator would not trust its only candidate; null when it gave no reason. */
    cloneReason: string | null;
    /** Status names of any `status:` labels the ticket still carries; a closed ticket with a non-done one needs its label fixed. */
    statusLabels?: string[];
}
export interface MissionEpic {
    id: string;
    title: string;
    /** The tracker's own status string; the classifier normalizes it. */
    status: string;
}
export type MissionRepositoryProblem = 'unset' | 'no-clone' | 'ambiguous-clone';
/** Signals of a pull request tagged with the repository it was read from; null for a mission with no repository. */
export type MissionPullRequest = PullRequestSignals & {
    repository: string | null;
};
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
    /** The wave each ticket was planned in, finished ones included; a ticket missing here reports no planned wave. */
    plannedWaves?: ReadonlyMap<string, number> | undefined;
    /** The epics of the scope; an open one whose tickets are all done is reported for closing. */
    epics?: MissionEpic[];
    /** Status of every blocker outside the scope; a blocker missing here counts as open. */
    externalBlockerStatus: Record<string, 'done' | 'open'>;
    prs: MissionPullRequest[];
    /** Merge decision per repository and pull request number, keyed by `MergeDecisionKey`. */
    decisions: Record<string, MergeDecision>;
    /**
     * `failed` when the host was configured but its read failed, so no ticket is judged by a missing PR;
     * `unconfigured` when there is no host, so open tickets wait but `todo` ones may still start. Defaults to `available`.
     * Per repository here; `prSignals` covers tickets that resolved to no repository.
     */
    prSignalsByRepository?: Record<string, PullRequestSignalsState>;
    prSignals?: PullRequestSignalsState;
    /** Where each repository's signals and policy were read from. */
    repositories?: MissionRepository[];
    /** The stored go-ahead and settled items of this mission in this checkout, when one was started. */
    run?: MissionRun | null;
    /** Most tickets in flight at once, building and in review together; defaults to 3. */
    maxTicketsInFlight?: number | undefined;
}
/**
 * Puts every ticket of a mission in exactly one bucket with one action and coded reasons.
 * Pure: it reads only its input, so a hook and an orchestrator that share it always agree.
 */
export declare class MissionClassifier {
    private readonly statuses;
    constructor(props?: TicketStatusClassifierProps);
    classify(input: MissionClassifierInput): MissionSnapshot;
    /** An open epic whose tickets are all done is ready to close; each gets a `close` item with the epic as its subject. */
    private completedEpicItems;
    /** An epic item is covered by a subset when any of its tickets is, so a subset mission can still close its epic. */
    private subsetCovers;
    /**
     * Keeps the bucket limit in the bucket's own order, preferring the items `next` counts, then other
     * items `next` does not exclude, then excluded ones, so a truncated bucket never hides work `next` names.
     */
    private truncate;
    /**
     * Keeps at most `cap` tickets in flight: a ticket is in flight when it is open and has an open pull request,
     * or is in progress or in review without one. Startable tickets beyond the free slots stop with `wip-limit`,
     * the earliest wave and id first, subset tickets before the rest, and starts a settled entry would hold last.
     */
    private applyWorkInProgressCap;
    /** A settled item holds while its ticket reports the action and pull request head it was settled at. */
    private runView;
    private decide;
    /** Any human-cleared reason means a person decides; else any fixable reason means remediate; else waiting will clear it. */
    private actionFor;
    private signalsState;
    private repositoryReason;
    /** An open pull request beats a merged one, then the highest number wins; closed ones never count. Only a pull request from the ticket's own repository matches. */
    private pickPullRequest;
    /**
     * The earliest epic with a started-but-open ticket, else the first epic with an open ticket. A started
     * ticket counts wherever it is; with a subset, only a subset ticket can open a new epic.
     */
    private epicInFlight;
    /** Tarjan's strongly connected components over blocked-by edges among open tickets; keeps real cycles only. */
    private cycles;
    private bucketFor;
    /** Numeric when both ids are all digits, else lexical, so Jira keys sort stably. */
    private compareIds;
    private fit;
    private limitRepositories;
    private limitWarnings;
}
export {};
