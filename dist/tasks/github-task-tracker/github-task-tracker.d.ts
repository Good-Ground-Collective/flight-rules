import type { z } from "zod";
import { GitHubTrackerConfigSchema } from "./github-tracker-config.schema.js";
import type { Attachment, Comment, CreateEpicInput, CreateInitiativeInput, CreateTicketInput, CreateTechnicalDesignInput, EntityMetadata, Epic, EpicProgress, Initiative, TaskTracker, TechnicalDesign, Ticket, TrackerPing, TrackerUser, UpdateEpicInput, UpdateInitiativeInput, UpdateTechnicalDesignInput, UpdateTicketInput } from "../task-tracker/task-tracker.js";
export type GitHubTrackerConfig = z.input<typeof GitHubTrackerConfigSchema>;
export declare class GitHubTaskTracker implements TaskTracker {
    private octokit;
    private gql;
    private readonly signIn;
    private owner;
    private repo;
    private readonly bodyMetadata;
    private readonly linkVisibilityTimeoutMs;
    private readonly linkPollIntervalMs;
    private readonly epicProgress;
    private readonly refs;
    constructor(props: GitHubTrackerConfig);
    createEpic(input: CreateEpicInput): Promise<Epic>;
    /**
     * Initiatives are GitHub Projects (v2) owned by the repo owner and linked to
     * the repo. The layered body and its LLM Context block live in the project README; epics are project
     * items. Project numbers are owner-scoped, so they can collide with issue numbers.
     */
    createInitiative(input: CreateInitiativeInput): Promise<Initiative>;
    getInitiative(id: string): Promise<Initiative>;
    linkEpicToInitiative(epicId: string, initiativeId: string): Promise<void>;
    getEpic(id: string): Promise<Epic>;
    /**
     * Reads an epic for progress reporting with one GraphQL request per 100
     * tickets, which carries each ticket's title, state, labels, body and
     * blockers. Comments and the blocking direction are never fetched.
     */
    getEpicProgress(id: string): Promise<EpicProgress>;
    createTicket(input: CreateTicketInput): Promise<Ticket>;
    getTicket(id: string): Promise<Ticket>;
    getTicketStatus(id: string): Promise<string>;
    getTicketFormatSignals(id: string): Promise<{
        issueType: string;
        metadata: EntityMetadata;
    }>;
    linkTicketToEpic(ticketId: string, epicId: string): Promise<void>;
    getTicketEpicId(ticketId: string): Promise<string | null>;
    blockTicket(ticketId: string, blockedById: string): Promise<void>;
    unblockTicket(ticketId: string, blockedById: string): Promise<void>;
    transitionTicket(ticketId: string, status: string): Promise<void>;
    /**
     * Closing the issue and setting its status label are both done, so a reader
     * of either signal sees a finished epic.
     */
    closeEpic(id: string): Promise<void>;
    /**
     * The status vocabulary is repo-wide, so no ticket id is needed. Values are
     * lowercased so they round-trip through transitionTicket to the same label.
     */
    listTransitions(): Promise<string[]>;
    /**
     * GitHub labels double as the tracker's type system — `epic`/`ticket` and
     * `status:<slug>` — so a generic label write could silently change a
     * ticket's size or status. Label lifecycle writes are Jira-only.
     */
    addLabel(ticketId: string, label: string): Promise<void>;
    removeLabel(ticketId: string, label: string): Promise<void>;
    updateEpicMetadata(epicId: string, patch: Partial<EntityMetadata>): Promise<void>;
    updateTicketMetadata(ticketId: string, patch: Partial<EntityMetadata>): Promise<void>;
    updateInitiativeMetadata(initiativeId: string, patch: Partial<EntityMetadata>): Promise<void>;
    updateEpicDescription(epicId: string, input: UpdateEpicInput): Promise<Epic>;
    updateTicketDescription(ticketId: string, input: UpdateTicketInput): Promise<Ticket>;
    updateInitiativeDescription(initiativeId: string, input: UpdateInitiativeInput): Promise<Initiative>;
    updateTddMetadata(tddId: string, patch: Partial<EntityMetadata>): Promise<void>;
    createTechnicalDesign(input: CreateTechnicalDesignInput): Promise<TechnicalDesign>;
    updateTechnicalDesign(id: string, input: UpdateTechnicalDesignInput): Promise<TechnicalDesign>;
    getTechnicalDesign(id: string): Promise<TechnicalDesign>;
    assertTechnicalDesignAttachments(): never;
    addTechnicalDesignAttachment(): Promise<Attachment>;
    addTechnicalDesignComment(id: string, body: string): Promise<Comment>;
    addComment(entityId: string, body: string): Promise<Comment>;
    addAttachment(ticketId: string, filePath: string): Promise<Attachment>;
    getUsers(): Promise<TrackerUser[]>;
    /** Reports no token scopes when the `x-oauth-scopes` header is absent or lists none. */
    ping(options?: {
        signal?: AbortSignal;
    }): Promise<TrackerPing>;
    /**
     * Some repositories may reject an issue type they do not define, so a 422 on
     * a typed create is retried once without the type; the body's metadata.kind
     * still records the bug.
     */
    private createIssue;
    /**
     * GitHub lists a new project item a few seconds after adding it, so a read
     * straight after a link can miss the epic. Poll until it is listed, up to
     * the timeout; the link has already succeeded, so a timeout is not an error.
     */
    private waitForProjectItem;
    private projectListsItem;
    /** Every GraphQL request goes through here, so a token without a needed scope is reported the same way everywhere. */
    private query;
    private projectNumber;
    /** Runs a project lookup, mapping GitHub's NOT_FOUND on `projectV2` to a readable error. */
    private projectQuery;
    private initiativeNotFound;
    private loadProject;
    private unappliedReporterWarnings;
    /** The README to store: the body with its metadata spliced in, refused when too long to be written. */
    private composeReadme;
    private updateProjectReadme;
    private replaceIssueBody;
    /**
     * The label set to write on an edit: the caller's labels plus the role
     * (`epic`/`ticket`) and any `status:` label the issue already carries, so a
     * `--labels` edit replaces the free-form labels without dropping the ones the
     * factory manages.
     */
    private mergeLabels;
    private resolveIssueId;
    /** A numeric epicId lives in the design's own repository; a stored qualified id is normalised. */
    private designEpicId;
    private discussionVariables;
    private issueTarget;
    private isSameIssue;
    private issueRefId;
    /**
     * Every issue GitHub lists for a sub-issue or dependency route, one page of
     * 100 at a time, so an epic or ticket with more links than a page is not cut off.
     */
    private listIssueRefs;
    /**
     * Every `status:` label the repo defines, paginated so a repo with more than
     * one page of labels cannot silently omit some. The vocabulary is repo-wide,
     * so a transition reads the labels of the repository the ticket lives in.
     */
    private statusLabelNames;
    /**
     * GitHub has no native in-progress/in-review concept, so status is encoded
     * as a `status:<slug>` label (matching the epic/ticket label convention).
     * A label the repo already defines under different capitalisation is the
     * same status, so its exact name is reused rather than adding a second label.
     */
    private swapStatusLabel;
    private labelName;
    private mapComment;
    private ticketStatus;
    private mapTicket;
    /** `trackerRepository` is set only for an issue living outside the configured repository, so a local ticket's shape is unchanged. */
    private trackerRepositoryField;
}
