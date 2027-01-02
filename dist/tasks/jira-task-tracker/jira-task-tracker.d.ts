import type { BodyFormat } from "../body-sections/body-sections.js";
import type { JiraOAuthTrackerConfig, JiraTrackerConfig } from "./jira-interfaces.js";
import type { Attachment, Comment, CreateEpicInput, CreateInitiativeInput, CreateTechnicalDesignInput, CreateTicketInput, EntityMetadata, Epic, EpicProgress, Initiative, TaskTracker, TechnicalDesign, Ticket, TrackerUser, UpdateEpicInput, UpdateInitiativeInput, UpdateTechnicalDesignInput, UpdateTechnicalDesignOptions, UpdateTicketInput } from "../task-tracker/task-tracker.js";
/**
 * The Jira / Jira Product Discovery backend. Epics map to the Epic issue type
 * and tickets to Story; parentage rides the native `parent` field, and entity
 * metadata round-trips through the ADF description via {@link AdfMetadataService}.
 * Blocking dependencies ride "Blocks" issue links, resolved by name from the
 * instance, and entity metadata updates splice back through the description.
 * Initiatives map to JPD Ideas in the configured discovery project, linked to
 * delivery epics via the "Polaris issue link" type. Technical designs are
 * Confluence pages in the configured space, their metadata held in a native
 * content property and their URL stamped onto the parent epic.
 */
export declare class JiraTaskTracker implements TaskTracker {
    private readonly client;
    private readonly confluence;
    private readonly project;
    private readonly jpdProject;
    private readonly confluenceSpaceKey;
    private readonly defaultReporter;
    private readonly metadata;
    private readonly bodyFormat;
    private readonly mimeTypes;
    private readonly media;
    private readonly mappedLoader;
    private readonly mappedTickets;
    private readonly mappedWriter;
    private issueTypes;
    private blocksLinkType;
    private deliveryLinkType;
    private confluenceSpaceId;
    private jpdProjectVerified;
    private footerRequestsInFlight;
    private readonly footerRequestWaiters;
    constructor(config: JiraTrackerConfig | JiraOAuthTrackerConfig);
    createEpic(input: CreateEpicInput): Promise<Epic>;
    getEpic(id: string): Promise<Epic>;
    getEpicProgress(id: string): Promise<EpicProgress>;
    createTicket(input: CreateTicketInput): Promise<Ticket>;
    getTicket(id: string): Promise<Ticket>;
    getTicketStatus(id: string): Promise<string>;
    getTicketFormatSignals(id: string): Promise<{
        issueType: string;
        metadata: EntityMetadata;
        bodyFormat?: BodyFormat | undefined;
    }>;
    getNewTicketBodyFormat(input: Pick<CreateTicketInput, "kind" | "kindInferred">): Promise<BodyFormat | undefined>;
    linkTicketToEpic(ticketId: string, epicId: string): Promise<void>;
    getTicketEpicId(ticketId: string): Promise<string | null>;
    blockTicket(ticketId: string, blockedById: string): Promise<void>;
    unblockTicket(ticketId: string, blockedById: string): Promise<void>;
    transitionTicket(ticketId: string, status: string): Promise<void>;
    closeEpic(id: string): Promise<void>;
    listTransitions(ticketId: string): Promise<string[]>;
    /**
     * Jira's `add`/`remove` label verbs are set operations, so the write is
     * atomic against whatever labels the issue already has — no read first.
     */
    addLabel(ticketId: string, label: string): Promise<void>;
    removeLabel(ticketId: string, label: string): Promise<void>;
    updateEpicMetadata(epicId: string, patch: Partial<EntityMetadata>): Promise<void>;
    updateTicketMetadata(ticketId: string, patch: Partial<EntityMetadata>): Promise<void>;
    updateTddMetadata(tddId: string, patch: Partial<EntityMetadata>): Promise<void>;
    updateInitiativeMetadata(initiativeId: string, patch: Partial<EntityMetadata>): Promise<void>;
    updateEpicDescription(epicId: string, input: UpdateEpicInput): Promise<Epic>;
    updateTicketDescription(ticketId: string, input: UpdateTicketInput): Promise<Ticket>;
    updateInitiativeDescription(initiativeId: string, input: UpdateInitiativeInput): Promise<Initiative>;
    createInitiative(input: CreateInitiativeInput): Promise<Initiative>;
    getInitiative(id: string): Promise<Initiative>;
    linkEpicToInitiative(epicId: string, initiativeId: string): Promise<void>;
    createTechnicalDesign(input: CreateTechnicalDesignInput): Promise<TechnicalDesign>;
    updateTechnicalDesign(id: string, input: UpdateTechnicalDesignInput, options?: UpdateTechnicalDesignOptions): Promise<TechnicalDesign>;
    getTechnicalDesign(id: string): Promise<TechnicalDesign>;
    assertTechnicalDesignAttachments(): void;
    /**
     * Uploads a file to a Confluence page. v2 has no upload endpoint, so this goes through v1;
     * the response's `extensions.fileId` is the media id an inline ADF node addresses it by.
     */
    addTechnicalDesignAttachment(id: string, filePath: string): Promise<Attachment>;
    addTechnicalDesignComment(id: string, body: string): Promise<Comment>;
    addComment(entityId: string, body: string): Promise<Comment>;
    /**
     * Uploads a file as a native Jira attachment and resolves the media UUID that
     * inline ADF media nodes address it by; Jira only reveals that UUID in the
     * redirect it issues for the attachment's content URL.
     */
    addAttachment(ticketId: string, filePath: string): Promise<Attachment>;
    getUsers(): Promise<TrackerUser[]>;
    ping(options?: {
        signal?: AbortSignal;
    }): Promise<void>;
    /**
     * Creates an issue reported by `reporter`, else by the default reporter. Jira refuses the whole
     * issue when it cannot set the reporter, so a refused create is sent once more without one, its
     * description starting with who asked.
     */
    private createIssue;
    private postIssue;
    private isReporterRefusal;
    /** The person's display name, or the account id when Jira will not give one. */
    private reporterName;
    /** Names the person as plain text rather than a mention, so nobody is notified. */
    private withRequester;
    private withWarnings;
    private searchChildren;
    private loadEpic;
    /** A done-category status reads as `closed` whatever the workflow calls it; the classifier is the only interpreter. */
    private ticketStatus;
    private mapTicket;
    private mapAttachment;
    private mapAttachments;
    private blockingLinks;
    private replaceIssueBody;
    private spliceDescriptionMetadata;
    /** An idea with no metadata gets no LLM Context node, rather than an empty one. */
    private ideaDescription;
    private deliveryLinkedKeys;
    private ensureJpdProject;
    private issueLinks;
    private fetchTransitions;
    /** Follows the v2 `_links.next` cursor so every attachment is read. */
    private pageAttachments;
    /** Confluence media nodes address a page's attachments by `fileId` within `contentId-<pageId>`. */
    private mediaLookup;
    private mapPageAttachment;
    private resolveShownMedia;
    private resolveBlocksLinkType;
    private resolveDeliveryLinkType;
    private parseMetadata;
    /** @param media filenames to uploaded media UUIDs, empty until the read path can resolve an issue's attachments. */
    private extractBody;
    private isMetadataNode;
    /**
     * A bug is created as the project's Bug type. A project with no Bug type uses the one available
     * issue type its mappings list with `format: bug-report`; failing that, an inferred bug kind
     * falls back to Story and an explicit one fails.
     */
    private resolveTicketIssueType;
    private mappedBugIssueTypes;
    private resolveIssueType;
    private availableIssueTypes;
    private issueTypeId;
    private projectIssueTypes;
    private resolveConfluenceSpaceId;
    private tddMetadataProperty;
    /** Reads root footer comments, each followed depth-first by its replies. */
    private footerComments;
    private footerCommentTree;
    /** Caps in-flight footer-comment requests across the whole traversal; slots are held only per request. */
    private withFooterRequestSlot;
    /** Follows the v2 `_links.next` cursor so every page is read. */
    private footerCommentPages;
    private mapFooterComment;
    private readAdfValue;
    private withoutTitleHeading;
    /** Converts the ADF body to markdown, or returns undefined when it is missing or unreadable. */
    private readAdfBody;
    /** Pages published as storage XHTML (or with an unparseable ADF body) fall back to the storage value unchanged. */
    private readStorageBody;
    private mapTechnicalDesign;
}
