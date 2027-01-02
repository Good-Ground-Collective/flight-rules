import { existsSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { z } from "zod";
import {
  AttachmentSpecSchema,
  type EvidenceAttachment,
  EvidenceUploadFailure,
  TechnicalDesignAttachmentUploader,
  TrackerEvidenceService,
} from "../tasks/evidence/evidence.js";
import { bodyFormatDetector } from "../tasks/body-sections/body-format-detector.js";
import { bodyValidationGuard } from "../tasks/body-validation/body-validation.js";
import type { BodyFormat } from "../tasks/body-sections/body-sections.js";
import {
  EpicEditEmptyError,
  InitiativeEditEmptyError,
  SandboxConflictError,
  TicketEditEmptyError,
  TicketKindConflictError,
  TicketRepositoryConflictError,
} from "./tracker-entity-errors.js";
import { SandboxSchema } from "../tasks/task-tracker/sandbox.schema.js";
import { RepositorySlugSchema } from "../git/repository/repository-slug.schema.js";
import { BodyMetadataService } from "../tasks/body-metadata/body-metadata.js";
import { portableContextGuard } from "../tasks/portable-context/portable-context.js";
import {
  CreateEpicInputSchema,
  CreateInitiativeInputSchema,
  CreateWarningsSchema,
  CommentSchema,
  CreateTechnicalDesignInputSchema,
  CreateTicketInputSchema,
  AttachmentSchema,
  EpicSchema,
  InitiativeSchema,
  TechnicalDesignSchema,
  TicketSchema,
  UpdateEpicInputSchema,
  UpdateInitiativeInputSchema,
  UpdateTechnicalDesignInputSchema,
  UpdateTicketInputSchema,
  type EntityMetadata,
  type TaskTracker,
  type UpdateEpicInput,
  TaskTrackerPartialWriteError,
} from "../tasks/task-tracker/task-tracker.js";
import type { OperationDescriptor, OperationHandlerResult } from "./operation-registry.js";
import {
  LaunchOperationAccessPolicy,
  MapOperationRegistry,
  type OperationAccessPolicy,
  type OperationRegistry,
} from "./operation-registry.js";
import { DefaultTrackerReadOperations } from "./tracker-read-operations.js";
import type { CloneLocator } from "../git/clone-locator/clone-locator.js";
import type { MergePolicySource } from "../pr/merge-policy/repository-merge-policy-source.js";
import type { PullRequestHost } from "../pr/pull-request-host/pull-request-host.js";
import type { Config } from "../shared/config.js";
import { DefaultTicketLifecycleOperations } from "./ticket-lifecycle-operations.js";

const labelListSchema = z
  .array(z.string())
  .transform((labels) => [...new Set(labels.map((label) => label.trim()).filter(Boolean))]);
const labelsSchema = labelListSchema.default([]);
const createEpicInput = z
  .object({
    ...CreateEpicInputSchema.shape,
    labels: labelsSchema,
    sandbox: SandboxSchema.optional(),
    allowLocalPaths: z.boolean().default(false),
    skipBodyValidation: z.boolean().default(false),
  })
  .strict();
const updateEpicInput = z
  .object({
    ...UpdateEpicInputSchema.shape,
    body: z.string().optional(),
    sandbox: SandboxSchema.optional(),
    labels: labelListSchema.optional(),
    allowLocalPaths: z.boolean().default(false),
    skipBodyValidation: z.boolean().default(false),
  })
  .strict();
const createInitiativeInput = CreateInitiativeInputSchema.extend({
  sandbox: SandboxSchema.optional(),
  allowLocalPaths: z.boolean().default(false),
  skipBodyValidation: z.boolean().default(false),
}).strict();
const updateInitiativeInput = UpdateInitiativeInputSchema.extend({
  body: z.string().optional(),
  sandbox: SandboxSchema.optional(),
  allowLocalPaths: z.boolean().default(false),
  skipBodyValidation: z.boolean().default(false),
}).strict();
const createTicketInput = z
  .object({
    ...CreateTicketInputSchema.shape,
    labels: labelsSchema,
    kindInferred: z.never().optional(),
    sandbox: SandboxSchema.optional(),
    allowLocalPaths: z.boolean().default(false),
    skipBodyValidation: z.boolean().default(false),
  })
  .strict();
const updateTicketInput = z
  .object({
    ...UpdateTicketInputSchema.shape,
    body: z.string().optional(),
    repository: RepositorySlugSchema.optional(),
    sandbox: SandboxSchema.optional(),
    labels: labelListSchema.optional(),
    allowLocalPaths: z.boolean().default(false),
    skipBodyValidation: z.boolean().default(false),
    attach: z.array(z.string().min(1)).default([]),
  })
  .strict();
const createTddInput = CreateTechnicalDesignInputSchema.extend({
  allowLocalPaths: z.boolean().default(false),
  attach: z.array(z.string().min(1)).default([]),
}).strict();
const updateTddInput = UpdateTechnicalDesignInputSchema.extend({
  allowLocalPaths: z.boolean().default(false),
  attach: z.array(z.string().min(1)).default([]),
}).strict();
const entityId = z.string().min(1);
const commentTddInput = z
  .object({ id: entityId, body: z.string(), allowLocalPaths: z.boolean().default(false) })
  .strict();
const linkInput = z.object({ epicId: entityId, initiativeId: entityId }).strict();
const partialTicketEdit = z.object({
  id: entityId,
  attachments: z.array(AttachmentSchema),
  body: z.string().optional(),
  completedSteps: z
    .array(z.enum(["body-updated", "repository-updated", "sandbox-updated"]))
    .optional()
    .describe("Writes that landed before the failure."),
});
const ticketEditResult = z.union([TicketSchema, partialTicketEdit]);
const partialTicketCreate = z.object({ id: entityId, title: z.string(), warnings: CreateWarningsSchema });
const ticketCreateResult = z.union([TicketSchema, partialTicketCreate]);
const partialEntityWrite = z.object({
  id: entityId,
  title: z.string().optional(),
  body: z.string().optional(),
});
const partialParentCreate = partialEntityWrite.extend({ warnings: CreateWarningsSchema });
const partialParentEdit = z.object({
  ...partialEntityWrite.shape,
  completedSteps: z
    .array(z.enum(["body-updated", "sandbox-updated"]))
    .optional()
    .describe("Writes that landed before the failure."),
});
const partialTddCreate = z.object({ id: entityId, epicId: entityId, body: z.string() });

/** How an edit reaches an epic or initiative: the tracker's writes and read for that node. */
type ParentNode<TParent> = {
  fields: z.ZodType<UpdateEpicInput>;
  updateDescription: (tracker: TaskTracker, id: string, fields: UpdateEpicInput) => Promise<TParent>;
  updateMetadata: (tracker: TaskTracker, id: string, patch: Partial<EntityMetadata>) => Promise<void>;
  read: (tracker: TaskTracker, id: string) => Promise<TParent>;
  EditEmptyError: new (message: string) => Error;
  bodyOnlyMessage: string;
};

const epicNode: ParentNode<z.infer<typeof EpicSchema>> = {
  fields: UpdateEpicInputSchema,
  updateDescription: (tracker, id, fields) => tracker.updateEpicDescription(id, fields),
  updateMetadata: (tracker, id, patch) => tracker.updateEpicMetadata(id, patch),
  read: (tracker, id) => tracker.getEpic(id),
  EditEmptyError: EpicEditEmptyError,
  bodyOnlyMessage: "title and labels require a body",
};

const initiativeNode: ParentNode<z.infer<typeof InitiativeSchema>> = {
  fields: UpdateInitiativeInputSchema,
  updateDescription: (tracker, id, fields) => tracker.updateInitiativeDescription(id, fields),
  updateMetadata: (tracker, id, patch) => tracker.updateInitiativeMetadata(id, patch),
  read: (tracker, id) => tracker.getInitiative(id),
  EditEmptyError: InitiativeEditEmptyError,
  bodyOnlyMessage: "title requires a body",
};

const propsSchema = z.object({
  getTracker: z.custom<() => TaskTracker>((value) => typeof value === "function"),
  getPrHost: z.custom<() => PullRequestHost>((value) => typeof value === "function").optional(),
  getPrHostFor: z.custom<(repository: string) => PullRequestHost>((value) => typeof value === "function").optional(),
  getCloneLocator: z.custom<() => CloneLocator>((value) => typeof value === "function").optional(),
  getMergePolicySource: z.custom<(cwd: string, defaultBranch: string) => MergePolicySource>((value) => typeof value === "function").optional(),
  getConfig: z
    .custom<() => Pick<Config, "repo" | "inProgressStatus" | "inReviewStatus" | "verificationStatus" | "doneStatus" | "maxTicketsInFlight">>(
      (value) => typeof value === "function",
    )
    .optional(),
  getTrackerIdentity: z.custom<() => string>((value) => typeof value === "function").optional(),
  cwd: z.string().min(1),
  trustedRoots: z.array(z.string().min(1)).default([]),
});

export interface TrackerEntityOperations {
  operations(): OperationDescriptor[];
  registry(policy?: OperationAccessPolicy): OperationRegistry;
}

/** Shares guarded tracker entity writes across CLI, MCP, and SDK callers. */
export class DefaultTrackerEntityOperations implements TrackerEntityOperations {
  private readonly props: z.infer<typeof propsSchema>;
  private readonly roots: string[];

  constructor(props: z.input<typeof propsSchema>) {
    this.props = propsSchema.parse(props);
    const roots = this.props.trustedRoots.length === 0 ? [this.props.cwd] : this.props.trustedRoots;
    this.roots = [...new Set(roots.map((root) => realpathSync(root)))];
  }

  operations(): OperationDescriptor[] {
    return [
      ...new DefaultTrackerReadOperations({
        getTracker: this.props.getTracker,
        ...(this.props.getPrHost === undefined ? {} : { getPrHost: this.props.getPrHost }),
        ...(this.props.getPrHostFor === undefined ? {} : { getPrHostFor: this.props.getPrHostFor }),
        ...(this.props.getCloneLocator === undefined ? {} : { getCloneLocator: this.props.getCloneLocator }),
        ...(this.props.getMergePolicySource === undefined ? {} : { getMergePolicySource: this.props.getMergePolicySource }),
        ...(this.props.getConfig === undefined ? {} : { getConfig: this.props.getConfig }),
        ...(this.props.getTrackerIdentity === undefined ? {} : { getTrackerIdentity: this.props.getTrackerIdentity }),
        cwd: this.props.cwd,
      }).operations(),
      ...new DefaultTicketLifecycleOperations({
        getTracker: this.props.getTracker,
        ...(this.props.getConfig === undefined ? {} : { getConfig: this.props.getConfig }),
        cwd: this.props.cwd,
        trustedRoots: this.props.trustedRoots,
      }).operations(),
      this.descriptor(
        "epic-create",
        "Create an epic with portable context and labels.",
        ["write", "network"],
        ["epic", "create"],
        createEpicInput,
        z.union([EpicSchema, partialParentCreate]),
        (input) => this.createEpic(input),
      ),
      this.descriptor(
        "epic-edit",
        "Update an epic description, title, labels, or sandbox.",
        ["write", "network"],
        ["epic", "edit"],
        z.object({ id: entityId, ...updateEpicInput.shape }).strict(),
        z.union([EpicSchema, partialParentEdit]),
        ({ id, ...input }) => this.editParent(id, input, epicNode),
      ),
      this.descriptor(
        "epic-close",
        "Close an epic whose tickets are all done.",
        ["write", "network"],
        ["epic", "close"],
        z.object({ id: entityId }).strict(),
        z.object({ id: entityId }),
        async ({ id }) => {
          await this.props.getTracker().closeEpic(id);
          return { id };
        },
      ),
      this.descriptor(
        "epic-link-initiative",
        "Link an epic to an initiative.",
        ["write", "network"],
        ["epic", "link-initiative"],
        linkInput,
        z.object({ epicId: entityId, initiativeId: entityId }),
        async ({ epicId, initiativeId }) => {
          await this.props.getTracker().linkEpicToInitiative(epicId, initiativeId);
          return { epicId, initiativeId };
        },
      ),
      this.descriptor(
        "initiative-create",
        "Create an initiative with portable context.",
        ["write", "network"],
        ["initiative", "create"],
        createInitiativeInput,
        z.union([InitiativeSchema, partialParentCreate]),
        (input) => this.createInitiative(input),
      ),
      this.descriptor(
        "initiative-edit",
        "Update an initiative description, title, or sandbox.",
        ["write", "network"],
        ["initiative", "edit"],
        z.object({ id: entityId, ...updateInitiativeInput.shape }).strict(),
        z.union([InitiativeSchema, partialParentEdit]),
        ({ id, ...input }) => this.editParent(id, input, initiativeNode),
      ),
      this.descriptor(
        "ticket-create",
        "Create a ticket with its parent, labels, and assignee.",
        ["write", "network"],
        ["ticket", "create"],
        createTicketInput,
        ticketCreateResult,
        (input) => this.createTicket(input),
      ),
      this.descriptor(
        "ticket-edit",
        "Update a ticket and attach local evidence files.",
        ["write", "network"],
        ["ticket", "edit"],
        z.object({ id: entityId, ...updateTicketInput.shape }).strict(),
        ticketEditResult,
        ({ id, ...input }) => this.editTicket(id, input),
      ),
      this.descriptor(
        "tdd-create",
        "Create a technical design under its parent epic.",
        ["write", "network"],
        ["tdd", "create"],
        createTddInput,
        z.union([TechnicalDesignSchema, partialTddCreate]),
        (input) => this.createTdd(input),
      ),
      this.descriptor(
        "tdd-comment",
        "Post a comment on a technical design.",
        ["write", "network"],
        ["tdd", "comment"],
        commentTddInput,
        CommentSchema,
        (input) => this.commentOnTdd(input),
      ),
      this.descriptor(
        "tdd-edit",
        "Update a technical design's title and/or body.",
        ["write", "network"],
        ["tdd", "edit"],
        z.object({ id: entityId, ...updateTddInput.shape }).strict(),
        z.union([TechnicalDesignSchema, partialEntityWrite]),
        ({ id, ...input }) => this.editTdd(id, input),
      ),
    ];
  }

  registry(policy?: OperationAccessPolicy): OperationRegistry {
    return new MapOperationRegistry({
      operations: this.operations(),
      policy:
        policy ??
        new LaunchOperationAccessPolicy({ allowedEffects: ["read", "network", "process"] }),
    });
  }

  private descriptor<TInput, TOutput>(
    id: string,
    description: string,
    effects: ("write" | "network")[],
    path: string[],
    inputSchema: z.ZodType<TInput>,
    outputSchema: z.ZodType<TOutput>,
    handler: (
      input: TInput,
    ) => OperationHandlerResult<TOutput> | Promise<OperationHandlerResult<TOutput>>,
  ): OperationDescriptor<TInput, TOutput> {
    return {
      id,
      description,
      effects,
      cli: { path, aliases: [] },
      inputSchema,
      outputSchema,
      handler,
    };
  }

  private async createEpic(input: z.infer<typeof createEpicInput>) {
    const fields = CreateEpicInputSchema.parse(this.validatedParent(input));
    return this.createParent(fields, () => this.props.getTracker().createEpic(fields));
  }

  private async createInitiative(input: z.infer<typeof createInitiativeInput>) {
    const fields = CreateInitiativeInputSchema.parse(this.validatedParent(input));
    return this.createParent(fields, () => this.props.getTracker().createInitiative(fields));
  }

  /** Refuses an epic or initiative body that must not be written, and records the requested sandbox in its metadata. */
  private validatedParent(
    input: z.infer<typeof createEpicInput> | z.infer<typeof createInitiativeInput>,
  ) {
    this.assertPortable(input.body, input.allowLocalPaths);
    this.assertSandboxWritable(input);
    this.assertBodyFormat(input.body, input.skipBodyValidation);
    if (input.sandbox === undefined) return input;
    return { ...input, metadata: { ...input.metadata, sandbox: input.sandbox } };
  }

  private async createParent<TParent>(
    fields: { title: string; body: string },
    create: () => Promise<TParent>,
  ) {
    try {
      return await create();
    } catch (error) {
      if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
      return {
        status: "partial" as const,
        data: {
          id: error.id,
          title: fields.title,
          body: fields.body,
          ...(error.warnings === undefined ? {} : { warnings: error.warnings }),
        },
        error: { name: error.name, message: error.message },
      };
    }
  }

  private async editParent<TParent>(
    id: string,
    input: z.infer<typeof updateEpicInput> | z.infer<typeof updateInitiativeInput>,
    node: ParentNode<TParent>,
  ) {
    if (input.body === undefined) return this.editParentSandbox(id, input, node);

    this.assertPortable(input.body, input.allowLocalPaths);
    this.assertSandboxAgrees({ sandbox: input.sandbox }, this.llmContextMetadata(input.body).sandbox);
    this.assertBodyFormat(input.body, input.skipBodyValidation);
    const fields = node.fields.parse(input);
    const bodyWritten = {
      id,
      ...(fields.title === undefined ? {} : { title: fields.title }),
      body: fields.body,
    };
    const tracker = this.props.getTracker();

    let parent;
    try {
      parent = await node.updateDescription(tracker, id, fields);
    } catch (error) {
      if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
      return this.partialResult(
        {
          ...bodyWritten,
          ...(input.sandbox === undefined ? {} : { completedSteps: ["body-updated" as const] }),
        },
        error,
      );
    }
    if (input.sandbox === undefined) return parent;

    try {
      await node.updateMetadata(tracker, id, { sandbox: input.sandbox });
    } catch (error) {
      return this.partialResult({ ...bodyWritten, completedSteps: ["body-updated" as const] }, error);
    }

    try {
      return await node.read(tracker, id);
    } catch (error) {
      return this.partialResult(
        { ...bodyWritten, completedSteps: ["body-updated" as const, "sandbox-updated" as const] },
        error,
      );
    }
  }

  private async editParentSandbox<TParent>(
    id: string,
    input: z.infer<typeof updateEpicInput> | z.infer<typeof updateInitiativeInput>,
    node: ParentNode<TParent>,
  ) {
    if (input.sandbox === undefined) {
      throw new node.EditEmptyError("one of body or sandbox is required");
    }
    if (input.title !== undefined || ("labels" in input && input.labels !== undefined)) {
      throw new node.EditEmptyError(node.bodyOnlyMessage);
    }

    const tracker = this.props.getTracker();
    await node.updateMetadata(tracker, id, { sandbox: input.sandbox });
    try {
      return await node.read(tracker, id);
    } catch (error) {
      return this.partialResult({ id, completedSteps: ["sandbox-updated" as const] }, error);
    }
  }

  /** A malformed block yields no metadata because body validation reports it separately. */
  private llmContextMetadata(body: string): EntityMetadata {
    try {
      return new BodyMetadataService().parse(body);
    } catch {
      return {};
    }
  }

  /** The sandbox the body's block states, known or not; a malformed block states none. */
  private llmContextStoredSandbox(body: string): unknown {
    try {
      return new BodyMetadataService().readBlock(body).sandbox;
    } catch {
      return undefined;
    }
  }

  private disagreement(sources: { name: string; value: unknown }[]): string | undefined {
    const [first, ...rest] = sources.filter((source) => source.value !== undefined);
    const disagreeing = rest.find((source) => source.value !== first?.value);
    if (first === undefined || disagreeing === undefined) return undefined;
    return `${first.name} "${String(first.value)}" conflicts with ${disagreeing.name} "${String(disagreeing.value)}"`;
  }

  private assertRepositoryAgrees(
    input: { repository?: string | undefined; metadata?: EntityMetadata | undefined },
    blockRepository: unknown,
  ) {
    const conflict = this.disagreement([
      { name: "repository", value: input.repository },
      { name: "metadata.repository", value: input.metadata?.repository },
      { name: "the body's LLM Context repository", value: blockRepository },
    ]);
    if (conflict !== undefined) throw new TicketRepositoryConflictError(conflict);
  }

  private assertSandboxAgrees(
    input: { sandbox?: string | undefined; metadata?: EntityMetadata | undefined },
    blockSandbox: unknown,
  ) {
    const conflict = this.disagreement([
      { name: "sandbox", value: input.sandbox },
      { name: "metadata.sandbox", value: input.metadata?.sandbox },
      { name: "the body's LLM Context sandbox", value: blockSandbox },
    ]);
    if (conflict !== undefined) throw new SandboxConflictError(conflict);
  }

  /** A create refuses an unknown sandbox in the body, which a read would silently take as unmarked. */
  private assertSandboxWritable(input: {
    body: string;
    sandbox?: string | undefined;
    metadata?: EntityMetadata | undefined;
  }) {
    const blockSandbox = this.llmContextStoredSandbox(input.body);
    if (blockSandbox !== undefined) SandboxSchema.parse(blockSandbox);
    this.assertSandboxAgrees(input, blockSandbox);
  }

  private async createTicket(input: z.infer<typeof createTicketInput>) {
    this.assertPortable(input.body, input.allowLocalPaths);
    this.assertSandboxWritable(input);

    const blockContext = this.llmContextMetadata(input.body);
    const blockKind = blockContext.kind;
    this.assertRepositoryAgrees(input, blockContext.repository);
    if (input.metadata?.repository !== undefined) RepositorySlugSchema.parse(input.metadata.repository);
    if (blockContext.repository !== undefined) RepositorySlugSchema.parse(blockContext.repository);
    if (
      input.kind !== undefined &&
      input.metadata?.kind !== undefined &&
      input.metadata.kind !== input.kind
    ) {
      throw new TicketKindConflictError(
        `kind "${input.kind}" conflicts with metadata.kind "${input.metadata.kind}"`,
      );
    }
    if (input.kind !== undefined && blockKind !== undefined && blockKind !== input.kind) {
      throw new TicketKindConflictError(
        `kind "${input.kind}" conflicts with the body's LLM Context kind "${blockKind}"`,
      );
    }
    if (
      input.metadata?.kind !== undefined &&
      blockKind !== undefined &&
      input.metadata.kind !== blockKind
    ) {
      throw new TicketKindConflictError(
        `metadata.kind "${input.metadata.kind}" conflicts with the body's LLM Context kind "${blockKind}"`,
      );
    }
    const headingKind =
      bodyFormatDetector.detect({ body: input.body, metadata: {} }) === "bug-report"
        ? "bug"
        : undefined;
    const kind = input.kind ?? input.metadata?.kind ?? blockKind ?? headingKind;
    const requested = {
      ...(kind === undefined ? {} : { kind }),
      ...(input.sandbox === undefined ? {} : { sandbox: input.sandbox }),
    };
    const metadata = Object.keys(requested).length === 0 ? input.metadata : { ...input.metadata, ...requested };

    const kindFields = {
      ...(kind === undefined ? {} : { kind }),
      ...(kind !== undefined && input.kind === undefined ? { kindInferred: true } : {}),
    };
    const mappedFormat = input.skipBodyValidation
      ? undefined
      : await this.props.getTracker().getNewTicketBodyFormat?.(kindFields);
    this.assertBodyFormat(
      input.body,
      input.skipBodyValidation,
      this.ticketBodyFormat({
        body: input.body,
        metadata: metadata ?? {},
        ...(mappedFormat === undefined ? {} : { bodyFormat: mappedFormat }),
      }),
    );
    const fields = CreateTicketInputSchema.parse({
      ...input,
      ...kindFields,
      ...(metadata === undefined ? {} : { metadata }),
    });

    try {
      return await this.props.getTracker().createTicket(fields);
    } catch (error) {
      if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
      return {
        status: "partial" as const,
        data: {
          id: error.id,
          title: fields.title,
          ...(error.warnings === undefined ? {} : { warnings: error.warnings }),
        },
        error: { name: error.name, message: error.message },
      };
    }
  }

  private async editTicket(id: string, input: z.infer<typeof updateTicketInput>) {
    const patch = {
      ...(input.repository === undefined ? {} : { repository: input.repository }),
      ...(input.sandbox === undefined ? {} : { sandbox: input.sandbox }),
    };
    const metadataSteps = [
      ...(input.repository === undefined ? [] : ["repository-updated" as const]),
      ...(input.sandbox === undefined ? [] : ["sandbox-updated" as const]),
    ];
    if (input.body === undefined && metadataSteps.length === 0) {
      throw new TicketEditEmptyError("one of body, repository or sandbox is required");
    }
    if (input.body === undefined) {
      if (input.title !== undefined || input.labels !== undefined || input.attach.length > 0) {
        throw new TicketEditEmptyError("title, labels and attach require a body");
      }
      const tracker = this.props.getTracker();
      await tracker.updateTicketMetadata(id, patch);
      try {
        return await tracker.getTicket(id);
      } catch (error) {
        return this.partialResult({ id, attachments: [], completedSteps: metadataSteps }, error);
      }
    }

    const blockContext = this.llmContextMetadata(input.body);
    this.assertRepositoryAgrees({ repository: input.repository }, blockContext.repository);
    this.assertSandboxAgrees({ sandbox: input.sandbox }, blockContext.sandbox);
    if (blockContext.repository !== undefined) RepositorySlugSchema.parse(blockContext.repository);

    const written = await this.editTicketBody(id, { ...input, body: input.body });
    if ("partial" in written) return written.partial;
    if (metadataSteps.length === 0) return written.ticket;

    const tracker = this.props.getTracker();
    const bodyWritten = { id, attachments: written.attachments, body: input.body };
    try {
      await tracker.updateTicketMetadata(id, patch);
    } catch (error) {
      return this.partialResult({ ...bodyWritten, completedSteps: ["body-updated" as const] }, error);
    }

    try {
      return await tracker.getTicket(id);
    } catch (error) {
      return this.partialResult(
        { ...bodyWritten, completedSteps: ["body-updated" as const, ...metadataSteps] },
        error,
      );
    }
  }

  private partialResult<TData>(data: TData, error: unknown) {
    return {
      status: "partial" as const,
      data,
      error: {
        name: error instanceof Error ? error.name : "Error",
        message: error instanceof Error ? error.message : String(error),
      },
    };
  }

  private async editTicketBody(id: string, input: z.infer<typeof updateTicketInput> & { body: string }) {
    if (!input.skipBodyValidation) {
      const stored = await this.props.getTracker().getTicketFormatSignals(id);
      const isBug = stored.issueType.toLowerCase() === "bug";
      this.assertBodyFormat(
        input.body,
        false,
        this.ticketBodyFormat({
          body: input.body,
          metadata: stored.metadata,
          ...(isBug ? { issueType: stored.issueType } : {}),
          ...(stored.bodyFormat === undefined ? {} : { bodyFormat: stored.bodyFormat }),
        }),
      );
    }

    const specs = input.attach;
    const safeSpecs = specs.map((spec) => {
      const parsed = AttachmentSpecSchema.parse(spec);
      return `${this.trustedFilePath(parsed.path)}#${parsed.caption}`;
    });
    const tracker = this.props.getTracker();
    const evidence = new TrackerEvidenceService({ tracker });
    let body = input.body;
    let attachments: Awaited<ReturnType<TrackerEvidenceService["attach"]>>["attachments"] = [];
    if (safeSpecs.length > 0) {
      body = evidence.prepareBody({ body, specs: safeSpecs });
      this.assertPortable(body, input.allowLocalPaths);
      try {
        const result = await evidence.attach({
          ticketId: id,
          body: input.body,
          specs: safeSpecs,
        });
        body = result.body;
        attachments = result.attachments;
      } catch (error) {
        if (!(error instanceof EvidenceUploadFailure) || error.attachments.length === 0) {
          if (error instanceof EvidenceUploadFailure) throw error.cause;
          throw error;
        }
        return { partial: this.partialResult({ id, attachments: error.attachments, body: input.body }, error.cause) };
      }
    } else {
      this.assertPortable(body, input.allowLocalPaths);
    }
    try {
      const fields = UpdateTicketInputSchema.parse(input);
      const ticket = await tracker.updateTicketDescription(id, { ...fields, body });
      return { ticket, attachments };
    } catch (error) {
      if (attachments.length === 0 && !TaskTrackerPartialWriteError.isPartialWrite(error))
        throw error;
      const bodyLanded = TaskTrackerPartialWriteError.isPartialWrite(error);
      const metadataRequested = input.repository !== undefined || input.sandbox !== undefined;
      return {
        partial: this.partialResult(
          {
            id,
            attachments,
            body,
            ...(bodyLanded && metadataRequested ? { completedSteps: ["body-updated" as const] } : {}),
          },
          error,
        ),
      };
    }
  }

  private async createTdd(input: z.infer<typeof createTddInput>) {
    const { allowLocalPaths, attach, ...rest } = input;
    const fields = CreateTechnicalDesignInputSchema.parse(rest);
    const tracker = this.props.getTracker();
    if (attach.length === 0) {
      this.assertPortable(fields.body, allowLocalPaths);
      try {
        return await tracker.createTechnicalDesign(fields);
      } catch (error) {
        return this.partialTddCreate(error, fields);
      }
    }

    tracker.assertTechnicalDesignAttachments();
    const specs = this.trustedSpecs(attach);
    const evidence = new TrackerEvidenceService({
      tracker: new TechnicalDesignAttachmentUploader({ tracker }),
    });
    const prepared = evidence.prepareBody({ body: fields.body, specs });
    this.assertPortable(prepared, allowLocalPaths);

    let id: string | undefined;
    try {
      const created = await tracker.createTechnicalDesign({ ...fields, body: prepared });
      id = created.id;
      const uploaded = await evidence.attach({ ticketId: id, body: fields.body, specs });
      return await tracker.updateTechnicalDesign(
        id,
        { body: uploaded.body },
        { uploaded: uploaded.attachments },
      );
    } catch (error) {
      const cause = error instanceof EvidenceUploadFailure ? error.cause : error;
      if (id === undefined) return this.partialTddCreate(cause, fields);
      return {
        status: "partial" as const,
        data: { id, epicId: fields.epicId, body: fields.body },
        error: {
          name: cause instanceof Error ? cause.name : "Error",
          message: cause instanceof Error ? cause.message : String(cause),
        },
      };
    }
  }

  private partialTddCreate(error: unknown, fields: { epicId: string; body: string }) {
    if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
    return {
      status: "partial" as const,
      data: { id: error.id, epicId: fields.epicId, body: fields.body },
      error: { name: error.name, message: error.message },
    };
  }

  private trustedSpecs(attach: readonly string[]): string[] {
    return attach.map((spec) => {
      const parsed = AttachmentSpecSchema.parse(spec);
      return `${this.trustedFilePath(parsed.path)}#${parsed.caption}`;
    });
  }

  private async commentOnTdd(input: z.infer<typeof commentTddInput>) {
    this.assertPortable(input.body, input.allowLocalPaths);
    return this.props.getTracker().addTechnicalDesignComment(input.id, input.body);
  }

  private async editTdd(id: string, input: z.infer<typeof updateTddInput>) {
    const { allowLocalPaths, attach, ...rest } = input;
    if (rest.body === undefined && rest.title === undefined) {
      throw new Error("tdd edit needs a new title, a new body, or both");
    }
    if (attach.length > 0 && rest.body === undefined) {
      throw new Error("tdd edit --attach needs a new body to reference the attached files");
    }
    let fields = UpdateTechnicalDesignInputSchema.parse(rest);
    const tracker = this.props.getTracker();
    if (fields.body === undefined) {
      return this.updateTdd(id, fields);
    }
    if (attach.length === 0) {
      this.assertPortable(fields.body, allowLocalPaths);
      return this.updateTdd(id, fields);
    }

    tracker.assertTechnicalDesignAttachments();
    const specs = this.trustedSpecs(attach);
    const evidence = new TrackerEvidenceService({
      tracker: new TechnicalDesignAttachmentUploader({ tracker }),
    });
    this.assertPortable(evidence.prepareBody({ body: fields.body, specs }), allowLocalPaths);
    let uploadedAttachments: EvidenceAttachment[] | undefined;
    try {
      const uploaded = await evidence.attach({ ticketId: id, body: fields.body, specs });
      fields = { ...fields, body: uploaded.body };
      uploadedAttachments = uploaded.attachments;
    } catch (error) {
      if (!(error instanceof EvidenceUploadFailure)) throw error;
      if (error.attachments.length === 0) throw error.cause;
      return this.partialTddEdit(id, fields, error.cause);
    }
    try {
      return await this.props.getTracker().updateTechnicalDesign(id, fields, {
        ...(uploadedAttachments === undefined ? {} : { uploaded: uploadedAttachments }),
      });
    } catch (error) {
      return this.partialTddEdit(id, fields, error);
    }
  }

  private async updateTdd(id: string, fields: z.infer<typeof UpdateTechnicalDesignInputSchema>) {
    try {
      return await this.props.getTracker().updateTechnicalDesign(id, fields);
    } catch (error) {
      if (!TaskTrackerPartialWriteError.isPartialWrite(error)) throw error;
      return this.partialTddEdit(id, fields, error);
    }
  }

  private partialTddEdit(
    id: string,
    fields: z.infer<typeof UpdateTechnicalDesignInputSchema>,
    cause: unknown,
  ) {
    return {
      status: "partial" as const,
      data: {
        id,
        ...(fields.title === undefined ? {} : { title: fields.title }),
        ...(fields.body === undefined ? {} : { body: fields.body }),
      },
      error: {
        name: cause instanceof Error ? cause.name : "Error",
        message: cause instanceof Error ? cause.message : String(cause),
      },
    };
  }

  /**
   * Epics and initiatives are layered bodies; a ticket's format follows its metadata kind,
   * then a Bug issue type, then a leading `## Symptom`.
   */
  private ticketBodyFormat(signals: {
    body: string;
    metadata: EntityMetadata;
    issueType?: string;
    bodyFormat?: BodyFormat;
  }): BodyFormat {
    return bodyFormatDetector.detect(signals);
  }

  private assertBodyFormat(
    body: string,
    skipBodyValidation = false,
    format: BodyFormat = "layered-body",
  ): void {
    bodyValidationGuard.assertValid(body, { format, skipBodyValidation });
  }

  private assertPortable(body: string, allowLocalPaths = false): void {
    portableContextGuard.assertPortable(body, { allowLocalPaths });
  }

  private trustedFilePath(path: string): string {
    const absolute = isAbsolute(path) ? path : resolve(this.props.cwd, path);
    if (!existsSync(absolute)) throw new Error(`Attachment file does not exist: ${path}`);
    const realPath = realpathSync(absolute);
    const stat = statSync(realPath);
    const contained = this.roots.some((root) => {
      const fromRoot = relative(root, realPath);
      return fromRoot === "" || (!fromRoot.startsWith("..") && !isAbsolute(fromRoot));
    });
    if (!contained || !stat.isFile())
      throw new Error(`Attachment file is outside trusted roots: ${path}`);
    return realPath;
  }
}
