import { z } from "zod";
import type { BodyFormat } from "../body-sections/body-sections.js";
import { RepositorySlugSchema } from "../../git/repository/repository-slug.schema.js";
import { SandboxSchema } from "./sandbox.schema.js";
import { StoredSandboxSchema } from "./stored-sandbox.schema.js";
import { ReporterAccountIdSchema } from "./reporter-account-id.schema.js";

export const entitySizes = ["ticket", "epic", "initiative"] as const;
export type EntitySize = (typeof entitySizes)[number];

export const TrackerUserSchema = z.object({
  accountId: z.string(),
  displayName: z.string(),
});

export type TrackerUser = z.infer<typeof TrackerUserSchema>;

export const EntityMetadataSchema = z
  .object({
    tddId: z.number().optional(),
    epicId: z.union([z.number(), z.string()]).optional(),
    notes: z.string().optional(),
    /** Explicit body-format override read first by BodyFormatDetector (docs/bug-report-format.md). */
    kind: z.enum(["bug", "story"]).optional(),
    /** Why a blocked-by edge leaves this ticket's epic, keyed by blocker id (docs/epic-boundaries.md). */
    crossEpicReasons: z.record(z.string(), z.string()).optional(),
    repository: z
      .unknown()
      .describe(
        "Repository (`owner/repo`) the ticket's work belongs in; accepted as any value so a malformed stored value never fails a read; validated on write and narrowed on read by StoredRepositorySchema.",
      )
      .optional(),
    /** Absent means the work runs in a container (docs/layered-body-format.md). */
    sandbox: StoredSandboxSchema,
  })
  .passthrough();

export type EntityMetadata = z.infer<typeof EntityMetadataSchema>;

/** Metadata a create may store: unlike a read, it refuses a `sandbox` it does not know. */
const createEntityMetadata = EntityMetadataSchema.extend({ sandbox: SandboxSchema.optional() }).partial().optional();

const createReporter = ReporterAccountIdSchema.optional().describe(
  "Account id of the person who asked for the work, set as its reporter. When Jira refuses it, the work is created " +
    "without one and says who asked; GitHub cannot set a reporter. Either case returns a warning.",
);

export const CreateWarningsSchema = z
  .array(z.string())
  .optional()
  .describe("What was asked of a create and not applied, such as a reporter.");

export const CommentSchema = z.object({
  id: z.string(),
  body: z.string(),
  author: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const AttachmentSchema = z.object({
  id: z.string(),
  filename: z.string(),
  mimeType: z.string(),
  size: z.number().optional(),
  mediaUuid: z.string().optional(),
});

export const TechnicalDesignSchema = z.object({
  id: z.string(),
  epicId: z.string(),
  url: z.string().optional(),
  body: z.string(),
  comments: z.array(CommentSchema),
  attachments: z.array(AttachmentSchema).default([]),
  metadata: EntityMetadataSchema.default({}),
  updatedAt: z.string(),
});

export const TicketSchema = z.object({
  id: z.string(),
  size: z.literal("ticket"),
  status: z.string(),
  labels: z.array(z.string()),
  statusLabels: z
    .array(z.string())
    .optional()
    .describe(
      "Status values the tracker encodes as labels (GitHub's `status:<value>` labels). Absent for trackers whose status lives in a workflow field, so their labels never read as a leftover status.",
    ),
  title: z.string(),
  body: z.string(),
  comments: z.array(CommentSchema),
  assignee: z.string().nullable(),
  attachments: z.array(AttachmentSchema).default([]),
  reporter: z.string().nullable().default(null),
  issueType: z.string().default("unknown"),
  blockedBy: z.array(z.string()).default([]),
  blocking: z.array(z.string()).default([]),
  repository: z.string().nullable().default(null),
  trackerRepository: z
    .string()
    .optional()
    .describe("The `owner/repo` the tracker issue lives in, set only when that is not the configured repository. Unlike `repository`, it is not a stored placement and never makes a mission mixed."),
  metadata: EntityMetadataSchema.default({}),
  bodyFormat: z
    .enum(["layered-body", "bug-report"])
    .optional()
    .describe(
      "The body format the ticket's project mapping declares. Absent when no mapping sets one, so readers decide from the metadata kind, issue type and headings.",
    ),
  warnings: z
    .array(z.string())
    .optional()
    .describe(
      "Problems found while assembling the body from mapped fields, such as a field of an unsupported type, " +
        "and what a create did not apply, such as a reporter.",
    ),
  updatedAt: z.string(),
});

export const EpicSchema = z.object({
  id: z.string(),
  size: z.literal("epic"),
  status: z.string(),
  labels: z.array(z.string()),
  title: z.string(),
  body: z.string(),
  childIssues: z.array(TicketSchema),
  comments: z.array(CommentSchema),
  tdd: TechnicalDesignSchema.optional(),
  metadata: EntityMetadataSchema.default({}),
  updatedAt: z.string(),
  warnings: CreateWarningsSchema,
});

export const CreateEpicInputSchema = z.object({
  title: z.string(),
  body: z.string(),
  labels: z.array(z.string()).default([]),
  metadata: createEntityMetadata,
  reporter: createReporter,
});

export const CreateTicketInputSchema = z.object({
  title: z.string(),
  body: z.string(),
  /** Absent for a standalone ticket: a ticket-sized RFC has no epic to parent to. */
  epicId: z.string().optional(),
  labels: z.array(z.string()).default([]),
  assignee: z.string().optional(),
  reporter: createReporter,
  metadata: createEntityMetadata,
  repository: RepositorySlugSchema.optional(),
  kind: z
    .enum(["bug", "story"])
    .optional()
    .describe(
      "Ticket kind: `bug` creates a Bug-typed ticket validated as a bug report; " +
        "`story` a layered-body ticket.",
    ),
  kindInferred: z
    .boolean()
    .optional()
    .describe(
      "Set by the operation layer when `kind` was inferred (heading, LLM Context block or " +
        "metadata) rather than requested; a tracker with neither a Bug type nor a mapped " +
        "bug-report type then creates a Story instead of failing.",
    ),
});

export const CreateTechnicalDesignInputSchema = z.object({
  title: z.string(),
  body: z.string(),
  epicId: z.string(),
  metadata: EntityMetadataSchema.partial().optional(),
});

/**
 * A body-replacing edit. `body` is required (an edit always rewrites the
 * human-facing description); `title` and `labels` are absent to leave those
 * fields untouched. Entity metadata is preserved by the tracker, not passed
 * here — it is re-merged from the existing description on write.
 */
export const UpdateEpicInputSchema = z.object({
  body: z.string(),
  title: z.string().optional(),
  labels: z.array(z.string()).optional(),
});

export const UpdateTicketInputSchema = z.object({
  body: z.string(),
  title: z.string().optional(),
  labels: z.array(z.string()).optional(),
});

export const UpdateTechnicalDesignInputSchema = z.object({
  title: z.string().refine((title) => title.trim().length > 0, "title must not be empty").optional(),
  body: z.string().optional(),
});

export const UpdateInitiativeInputSchema = z.object({
  body: z.string(),
  title: z.string().optional(),
});

export const InitiativeSchema = z.object({
  id: z.string(),
  size: z.literal("initiative"),
  title: z.string(),
  body: z.string(),
  epics: z.array(z.object({ id: z.string(), title: z.string() })).default([]),
  metadata: EntityMetadataSchema.default({}),
  warnings: CreateWarningsSchema,
});

export const CreateInitiativeInputSchema = z.object({
  title: z.string(),
  body: z.string(),
  metadata: createEntityMetadata,
  reporter: createReporter,
});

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

const partialWriteErrorSchema = z.object({
  name: z.literal("TaskTrackerPartialWriteError"),
  id: z.string().min(1),
  message: z.string(),
  warnings: CreateWarningsSchema,
});

/**
 * A tracker write completed, but a follow-up step failed; callers can reconcile by id. Warnings the
 * write already earned join the message, which is all the command line prints.
 */
export class TaskTrackerPartialWriteError extends Error {
  override name = "TaskTrackerPartialWriteError";
  readonly id: string;
  readonly warnings: string[] | undefined;

  constructor(props: { id: string; cause: unknown; warnings?: string[] | undefined }) {
    const failure = props.cause instanceof Error ? props.cause.message : String(props.cause);
    super([failure, ...(props.warnings ?? [])].join("\n"), { cause: props.cause });
    this.id = props.id;
    this.warnings = props.warnings;
  }

  /** Recognizes adapter failures across independently bundled package entry points. */
  static isPartialWrite(error: unknown): error is TaskTrackerPartialWriteError {
    return error instanceof Error && partialWriteErrorSchema.safeParse(error).success;
  }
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
  getTicketFormatSignals(
    id: string,
  ): Promise<{ issueType: string; metadata: EntityMetadata; bodyFormat?: BodyFormat | undefined }>;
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
  updateInitiativeDescription(
    initiativeId: string,
    input: UpdateInitiativeInput,
  ): Promise<Initiative>;
  createInitiative(input: CreateInitiativeInput): Promise<Initiative>;
  getInitiative(id: string): Promise<Initiative>;
  linkEpicToInitiative(epicId: string, initiativeId: string): Promise<void>;
  createTechnicalDesign(input: CreateTechnicalDesignInput): Promise<TechnicalDesign>;
  /** Rewrites a design's title and/or body, keeping its metadata; an omitted field is left as it is. */
  updateTechnicalDesign(
    id: string,
    input: UpdateTechnicalDesignInput,
    options?: UpdateTechnicalDesignOptions,
  ): Promise<TechnicalDesign>;
  getTechnicalDesign(id: string): Promise<TechnicalDesign>;
  addComment(entityId: string, body: string): Promise<Comment>;
  addTechnicalDesignComment(id: string, body: string): Promise<Comment>;
  addAttachment(ticketId: string, filePath: string): Promise<Attachment>;
  /** Throws when the backend cannot attach files to a design, before any write is made. */
  assertTechnicalDesignAttachments(): void;
  addTechnicalDesignAttachment(id: string, filePath: string): Promise<Attachment>;
  getUsers(): Promise<TrackerUser[]>;
  /** Resolves when the tracker answers. A tracker with nothing to report about its sign-in resolves with nothing. */
  ping(options?: { signal?: AbortSignal }): Promise<TrackerPing | void>;
}
