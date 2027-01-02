import { z } from "zod";
import type { BodyFormat } from "../body-sections/body-sections.js";
export declare const entitySizes: readonly ["ticket", "epic", "initiative"];
export type EntitySize = (typeof entitySizes)[number];
export declare const TrackerUserSchema: z.ZodObject<{
    accountId: z.ZodString;
    displayName: z.ZodString;
}, z.core.$strip>;
export type TrackerUser = z.infer<typeof TrackerUserSchema>;
export declare const EntityMetadataSchema: z.ZodObject<{
    tddId: z.ZodOptional<z.ZodNumber>;
    epicId: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>;
    notes: z.ZodOptional<z.ZodString>;
    kind: z.ZodOptional<z.ZodEnum<{
        bug: "bug";
        story: "story";
    }>>;
    crossEpicReasons: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
    repository: z.ZodOptional<z.ZodUnknown>;
    sandbox: z.ZodCatch<z.ZodOptional<z.ZodEnum<{
        host: "host";
        container: "container";
    }>>>;
}, z.core.$loose>;
export type EntityMetadata = z.infer<typeof EntityMetadataSchema>;
export declare const CreateWarningsSchema: z.ZodOptional<z.ZodArray<z.ZodString>>;
export declare const CommentSchema: z.ZodObject<{
    id: z.ZodString;
    body: z.ZodString;
    author: z.ZodString;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
}, z.core.$strip>;
export declare const AttachmentSchema: z.ZodObject<{
    id: z.ZodString;
    filename: z.ZodString;
    mimeType: z.ZodString;
    size: z.ZodOptional<z.ZodNumber>;
    mediaUuid: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const TechnicalDesignSchema: z.ZodObject<{
    id: z.ZodString;
    epicId: z.ZodString;
    url: z.ZodOptional<z.ZodString>;
    body: z.ZodString;
    comments: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        body: z.ZodString;
        author: z.ZodString;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
    }, z.core.$strip>>;
    attachments: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        filename: z.ZodString;
        mimeType: z.ZodString;
        size: z.ZodOptional<z.ZodNumber>;
        mediaUuid: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    metadata: z.ZodDefault<z.ZodObject<{
        tddId: z.ZodOptional<z.ZodNumber>;
        epicId: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>;
        notes: z.ZodOptional<z.ZodString>;
        kind: z.ZodOptional<z.ZodEnum<{
            bug: "bug";
            story: "story";
        }>>;
        crossEpicReasons: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
        repository: z.ZodOptional<z.ZodUnknown>;
        sandbox: z.ZodCatch<z.ZodOptional<z.ZodEnum<{
            host: "host";
            container: "container";
        }>>>;
    }, z.core.$loose>>;
    updatedAt: z.ZodString;
}, z.core.$strip>;
export declare const TicketSchema: z.ZodObject<{
    id: z.ZodString;
    size: z.ZodLiteral<"ticket">;
    status: z.ZodString;
    labels: z.ZodArray<z.ZodString>;
    statusLabels: z.ZodOptional<z.ZodArray<z.ZodString>>;
    title: z.ZodString;
    body: z.ZodString;
    comments: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        body: z.ZodString;
        author: z.ZodString;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
    }, z.core.$strip>>;
    assignee: z.ZodNullable<z.ZodString>;
    attachments: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        filename: z.ZodString;
        mimeType: z.ZodString;
        size: z.ZodOptional<z.ZodNumber>;
        mediaUuid: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
    reporter: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    issueType: z.ZodDefault<z.ZodString>;
    blockedBy: z.ZodDefault<z.ZodArray<z.ZodString>>;
    blocking: z.ZodDefault<z.ZodArray<z.ZodString>>;
    repository: z.ZodDefault<z.ZodNullable<z.ZodString>>;
    trackerRepository: z.ZodOptional<z.ZodString>;
    metadata: z.ZodDefault<z.ZodObject<{
        tddId: z.ZodOptional<z.ZodNumber>;
        epicId: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>;
        notes: z.ZodOptional<z.ZodString>;
        kind: z.ZodOptional<z.ZodEnum<{
            bug: "bug";
            story: "story";
        }>>;
        crossEpicReasons: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
        repository: z.ZodOptional<z.ZodUnknown>;
        sandbox: z.ZodCatch<z.ZodOptional<z.ZodEnum<{
            host: "host";
            container: "container";
        }>>>;
    }, z.core.$loose>>;
    bodyFormat: z.ZodOptional<z.ZodEnum<{
        "layered-body": "layered-body";
        "bug-report": "bug-report";
    }>>;
    warnings: z.ZodOptional<z.ZodArray<z.ZodString>>;
    updatedAt: z.ZodString;
}, z.core.$strip>;
export declare const EpicSchema: z.ZodObject<{
    id: z.ZodString;
    size: z.ZodLiteral<"epic">;
    status: z.ZodString;
    labels: z.ZodArray<z.ZodString>;
    title: z.ZodString;
    body: z.ZodString;
    childIssues: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        size: z.ZodLiteral<"ticket">;
        status: z.ZodString;
        labels: z.ZodArray<z.ZodString>;
        statusLabels: z.ZodOptional<z.ZodArray<z.ZodString>>;
        title: z.ZodString;
        body: z.ZodString;
        comments: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            body: z.ZodString;
            author: z.ZodString;
            createdAt: z.ZodString;
            updatedAt: z.ZodString;
        }, z.core.$strip>>;
        assignee: z.ZodNullable<z.ZodString>;
        attachments: z.ZodDefault<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            filename: z.ZodString;
            mimeType: z.ZodString;
            size: z.ZodOptional<z.ZodNumber>;
            mediaUuid: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>>;
        reporter: z.ZodDefault<z.ZodNullable<z.ZodString>>;
        issueType: z.ZodDefault<z.ZodString>;
        blockedBy: z.ZodDefault<z.ZodArray<z.ZodString>>;
        blocking: z.ZodDefault<z.ZodArray<z.ZodString>>;
        repository: z.ZodDefault<z.ZodNullable<z.ZodString>>;
        trackerRepository: z.ZodOptional<z.ZodString>;
        metadata: z.ZodDefault<z.ZodObject<{
            tddId: z.ZodOptional<z.ZodNumber>;
            epicId: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>;
            notes: z.ZodOptional<z.ZodString>;
            kind: z.ZodOptional<z.ZodEnum<{
                bug: "bug";
                story: "story";
            }>>;
            crossEpicReasons: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
            repository: z.ZodOptional<z.ZodUnknown>;
            sandbox: z.ZodCatch<z.ZodOptional<z.ZodEnum<{
                host: "host";
                container: "container";
            }>>>;
        }, z.core.$loose>>;
        bodyFormat: z.ZodOptional<z.ZodEnum<{
            "layered-body": "layered-body";
            "bug-report": "bug-report";
        }>>;
        warnings: z.ZodOptional<z.ZodArray<z.ZodString>>;
        updatedAt: z.ZodString;
    }, z.core.$strip>>;
    comments: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        body: z.ZodString;
        author: z.ZodString;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
    }, z.core.$strip>>;
    tdd: z.ZodOptional<z.ZodObject<{
        id: z.ZodString;
        epicId: z.ZodString;
        url: z.ZodOptional<z.ZodString>;
        body: z.ZodString;
        comments: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            body: z.ZodString;
            author: z.ZodString;
            createdAt: z.ZodString;
            updatedAt: z.ZodString;
        }, z.core.$strip>>;
        attachments: z.ZodDefault<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            filename: z.ZodString;
            mimeType: z.ZodString;
            size: z.ZodOptional<z.ZodNumber>;
            mediaUuid: z.ZodOptional<z.ZodString>;
        }, z.core.$strip>>>;
        metadata: z.ZodDefault<z.ZodObject<{
            tddId: z.ZodOptional<z.ZodNumber>;
            epicId: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>;
            notes: z.ZodOptional<z.ZodString>;
            kind: z.ZodOptional<z.ZodEnum<{
                bug: "bug";
                story: "story";
            }>>;
            crossEpicReasons: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
            repository: z.ZodOptional<z.ZodUnknown>;
            sandbox: z.ZodCatch<z.ZodOptional<z.ZodEnum<{
                host: "host";
                container: "container";
            }>>>;
        }, z.core.$loose>>;
        updatedAt: z.ZodString;
    }, z.core.$strip>>;
    metadata: z.ZodDefault<z.ZodObject<{
        tddId: z.ZodOptional<z.ZodNumber>;
        epicId: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>;
        notes: z.ZodOptional<z.ZodString>;
        kind: z.ZodOptional<z.ZodEnum<{
            bug: "bug";
            story: "story";
        }>>;
        crossEpicReasons: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
        repository: z.ZodOptional<z.ZodUnknown>;
        sandbox: z.ZodCatch<z.ZodOptional<z.ZodEnum<{
            host: "host";
            container: "container";
        }>>>;
    }, z.core.$loose>>;
    updatedAt: z.ZodString;
    warnings: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
export declare const CreateEpicInputSchema: z.ZodObject<{
    title: z.ZodString;
    body: z.ZodString;
    labels: z.ZodDefault<z.ZodArray<z.ZodString>>;
    metadata: z.ZodOptional<z.ZodObject<{
        tddId: z.ZodOptional<z.ZodOptional<z.ZodNumber>>;
        epicId: z.ZodOptional<z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>>;
        notes: z.ZodOptional<z.ZodOptional<z.ZodString>>;
        kind: z.ZodOptional<z.ZodOptional<z.ZodEnum<{
            bug: "bug";
            story: "story";
        }>>>;
        crossEpicReasons: z.ZodOptional<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>>;
        repository: z.ZodOptional<z.ZodOptional<z.ZodUnknown>>;
        sandbox: z.ZodOptional<z.ZodOptional<z.ZodEnum<{
            host: "host";
            container: "container";
        }>>>;
    }, z.core.$loose>>;
    reporter: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const CreateTicketInputSchema: z.ZodObject<{
    title: z.ZodString;
    body: z.ZodString;
    epicId: z.ZodOptional<z.ZodString>;
    labels: z.ZodDefault<z.ZodArray<z.ZodString>>;
    assignee: z.ZodOptional<z.ZodString>;
    reporter: z.ZodOptional<z.ZodString>;
    metadata: z.ZodOptional<z.ZodObject<{
        tddId: z.ZodOptional<z.ZodOptional<z.ZodNumber>>;
        epicId: z.ZodOptional<z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>>;
        notes: z.ZodOptional<z.ZodOptional<z.ZodString>>;
        kind: z.ZodOptional<z.ZodOptional<z.ZodEnum<{
            bug: "bug";
            story: "story";
        }>>>;
        crossEpicReasons: z.ZodOptional<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>>;
        repository: z.ZodOptional<z.ZodOptional<z.ZodUnknown>>;
        sandbox: z.ZodOptional<z.ZodOptional<z.ZodEnum<{
            host: "host";
            container: "container";
        }>>>;
    }, z.core.$loose>>;
    repository: z.ZodOptional<z.ZodString>;
    kind: z.ZodOptional<z.ZodEnum<{
        bug: "bug";
        story: "story";
    }>>;
    kindInferred: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
export declare const CreateTechnicalDesignInputSchema: z.ZodObject<{
    title: z.ZodString;
    body: z.ZodString;
    epicId: z.ZodString;
    metadata: z.ZodOptional<z.ZodObject<{
        tddId: z.ZodOptional<z.ZodOptional<z.ZodNumber>>;
        epicId: z.ZodOptional<z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>>;
        notes: z.ZodOptional<z.ZodOptional<z.ZodString>>;
        kind: z.ZodOptional<z.ZodOptional<z.ZodEnum<{
            bug: "bug";
            story: "story";
        }>>>;
        crossEpicReasons: z.ZodOptional<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>>;
        repository: z.ZodOptional<z.ZodOptional<z.ZodUnknown>>;
        sandbox: z.ZodOptional<z.ZodCatch<z.ZodOptional<z.ZodEnum<{
            host: "host";
            container: "container";
        }>>>>;
    }, z.core.$loose>>;
}, z.core.$strip>;
/**
 * A body-replacing edit. `body` is required (an edit always rewrites the
 * human-facing description); `title` and `labels` are absent to leave those
 * fields untouched. Entity metadata is preserved by the tracker, not passed
 * here — it is re-merged from the existing description on write.
 */
export declare const UpdateEpicInputSchema: z.ZodObject<{
    body: z.ZodString;
    title: z.ZodOptional<z.ZodString>;
    labels: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
export declare const UpdateTicketInputSchema: z.ZodObject<{
    body: z.ZodString;
    title: z.ZodOptional<z.ZodString>;
    labels: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
export declare const UpdateTechnicalDesignInputSchema: z.ZodObject<{
    title: z.ZodOptional<z.ZodString>;
    body: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const UpdateInitiativeInputSchema: z.ZodObject<{
    body: z.ZodString;
    title: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const InitiativeSchema: z.ZodObject<{
    id: z.ZodString;
    size: z.ZodLiteral<"initiative">;
    title: z.ZodString;
    body: z.ZodString;
    epics: z.ZodDefault<z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        title: z.ZodString;
    }, z.core.$strip>>>;
    metadata: z.ZodDefault<z.ZodObject<{
        tddId: z.ZodOptional<z.ZodNumber>;
        epicId: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>;
        notes: z.ZodOptional<z.ZodString>;
        kind: z.ZodOptional<z.ZodEnum<{
            bug: "bug";
            story: "story";
        }>>;
        crossEpicReasons: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>;
        repository: z.ZodOptional<z.ZodUnknown>;
        sandbox: z.ZodCatch<z.ZodOptional<z.ZodEnum<{
            host: "host";
            container: "container";
        }>>>;
    }, z.core.$loose>>;
    warnings: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
export declare const CreateInitiativeInputSchema: z.ZodObject<{
    title: z.ZodString;
    body: z.ZodString;
    metadata: z.ZodOptional<z.ZodObject<{
        tddId: z.ZodOptional<z.ZodOptional<z.ZodNumber>>;
        epicId: z.ZodOptional<z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodString]>>>;
        notes: z.ZodOptional<z.ZodOptional<z.ZodString>>;
        kind: z.ZodOptional<z.ZodOptional<z.ZodEnum<{
            bug: "bug";
            story: "story";
        }>>>;
        crossEpicReasons: z.ZodOptional<z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodString>>>;
        repository: z.ZodOptional<z.ZodOptional<z.ZodUnknown>>;
        sandbox: z.ZodOptional<z.ZodOptional<z.ZodEnum<{
            host: "host";
            container: "container";
        }>>>;
    }, z.core.$loose>>;
    reporter: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type Comment = z.infer<typeof CommentSchema>;
export type Attachment = z.infer<typeof AttachmentSchema>;
export type TechnicalDesign = z.infer<typeof TechnicalDesignSchema>;
export type Ticket = z.infer<typeof TicketSchema>;
export type Epic = z.infer<typeof EpicSchema>;
/**
 * An epic as progress reporting needs it: its tickets with status and blockers,
 * but no comments or blocking lists, and no blockers for finished tickets.
 */
export type EpicProgress = Pick<Epic, "id" | "title" | "status" | "childIssues">;
export type CreateEpicInput = z.infer<typeof CreateEpicInputSchema>;
export type CreateTicketInput = z.infer<typeof CreateTicketInputSchema>;
export type CreateTechnicalDesignInput = z.infer<typeof CreateTechnicalDesignInputSchema>;
export type Initiative = z.infer<typeof InitiativeSchema>;
export type CreateInitiativeInput = z.infer<typeof CreateInitiativeInputSchema>;
export type UpdateEpicInput = z.infer<typeof UpdateEpicInputSchema>;
export type UpdateTicketInput = z.infer<typeof UpdateTicketInputSchema>;
export type UpdateTechnicalDesignInput = z.infer<typeof UpdateTechnicalDesignInputSchema>;
export interface UpdateTechnicalDesignOptions {
    /** Attachments just uploaded to the design; trackers use their media ids in preference to a listing that may lag the upload. */
    uploaded?: readonly Attachment[];
}
export type UpdateInitiativeInput = z.infer<typeof UpdateInitiativeInputSchema>;
/**
 * A tracker write completed, but a follow-up step failed; callers can reconcile by id. Warnings the
 * write already earned join the message, which is all the command line prints.
 */
export declare class TaskTrackerPartialWriteError extends Error {
    name: string;
    readonly id: string;
    readonly warnings: string[] | undefined;
    constructor(props: {
        id: string;
        cause: unknown;
        warnings?: string[] | undefined;
    });
    /** Recognizes adapter failures across independently bundled package entry points. */
    static isPartialWrite(error: unknown): error is TaskTrackerPartialWriteError;
}
export interface TrackerPing {
    /** The scopes of the token that was used; left out when the tracker can't list them. */
    tokenScopes?: string[];
}
export interface TaskTracker {
    createEpic(input: CreateEpicInput): Promise<Epic>;
    getEpic(id: string): Promise<Epic>;
    /** The narrower read behind mission status: cheaper than `getEpic` because it skips what progress never uses. */
    getEpicProgress(id: string): Promise<EpicProgress>;
    createTicket(input: CreateTicketInput): Promise<Ticket>;
    getTicket(id: string): Promise<Ticket>;
    /** A ticket's status alone: the one fact mission status needs about a blocker outside its scope. */
    getTicketStatus(id: string): Promise<string>;
    /**
     * The two facts body validation needs about an existing ticket: its issue type and stored
     * metadata. Cheaper than `getTicket`.
     */
    getTicketFormatSignals(id: string): Promise<{
        issueType: string;
        metadata: EntityMetadata;
        bodyFormat?: BodyFormat | undefined;
    }>;
    /**
     * The body format a project's ticket shape mapping fixes for a ticket about to be created, or
     * undefined when none does. A tracker without ticket shape mappings leaves it out.
     */
    getNewTicketBodyFormat?(input: Pick<CreateTicketInput, "kind" | "kindInferred">): Promise<BodyFormat | undefined>;
    linkTicketToEpic(ticketId: string, epicId: string): Promise<void>;
    /** The ticket's parent epic id, or null when the ticket has no parent. */
    getTicketEpicId(ticketId: string): Promise<string | null>;
    blockTicket(ticketId: string, blockedById: string): Promise<void>;
    unblockTicket(ticketId: string, blockedById: string): Promise<void>;
    transitionTicket(ticketId: string, status: string): Promise<void>;
    /** Finishes an epic: closed on GitHub with its status label set, moved to its done status on Jira. */
    closeEpic(id: string): Promise<void>;
    listTransitions(ticketId: string): Promise<string[]>;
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
    /** Rewrites a design's title and/or body, keeping its metadata; an omitted field is left as it is. */
    updateTechnicalDesign(id: string, input: UpdateTechnicalDesignInput, options?: UpdateTechnicalDesignOptions): Promise<TechnicalDesign>;
    getTechnicalDesign(id: string): Promise<TechnicalDesign>;
    addComment(entityId: string, body: string): Promise<Comment>;
    addTechnicalDesignComment(id: string, body: string): Promise<Comment>;
    addAttachment(ticketId: string, filePath: string): Promise<Attachment>;
    /** Throws when the backend cannot attach files to a design, before any write is made. */
    assertTechnicalDesignAttachments(): void;
    addTechnicalDesignAttachment(id: string, filePath: string): Promise<Attachment>;
    getUsers(): Promise<TrackerUser[]>;
    /** Resolves when the tracker answers. A tracker with nothing to report about its sign-in resolves with nothing. */
    ping(options?: {
        signal?: AbortSignal;
    }): Promise<TrackerPing | void>;
}
