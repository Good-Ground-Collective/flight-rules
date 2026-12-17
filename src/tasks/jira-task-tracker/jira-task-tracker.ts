import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { z } from "zod";
import { StoredRepositorySchema } from "../task-tracker/stored-repository.schema.js";
import { JiraClient } from "./jira-client.js";
import { AmbiguousBugIssueTypeError } from "./ambiguous-bug-issue-type-error.js";
import { EpicCloseTransitionError } from "./epic-close-transition-error.js";
import { ConfluenceClient } from "./confluence-client.js";
import { ExtensionMimeTypeResolver, type MimeTypeResolver } from "../mime-types/mime-types.js";
import type { AdfDocNode, AdfNode } from "./adf.js";
import {
  markdownAdfConverter,
  type MarkdownAdfConverter,
  type MediaLookup,
} from "./markdown-adf.js";
import { JiraAdfMetadataService, type AdfMetadataService } from "./adf-metadata.js";
import { FileTicketShapeStore } from "../ticket-shape/file-ticket-shape-store.js";
import { FieldMappedTicketLoader, type MappedTicketLoader } from "./mapped-ticket/mapped-ticket-loader.js";
import { FieldMappedTicketReader, type MappedTicketReader } from "./mapped-ticket/mapped-ticket-reader.js";
import { FieldMappedTicketWriter, type MappedTicketWriter } from "./mapped-ticket/mapped-ticket-writer.js";
import type { BodyFormat } from "../body-sections/body-sections.js";
import type {
  JiraAssignableUser,
  JiraAttachment,
  JiraComment,
  JiraCreatedIssue,
  JiraIssue,
  JiraIssueLink,
  JiraIssueLinkTypesResponse,
  JiraTransitionsResponse,
  JiraIssueTypesResponse,
  JiraProject,
  JiraSearchResponse,
  JiraTrackerConfig,
} from "./jira-interfaces.js";
import type {
  ConfluenceFooterComment,
  ConfluenceAttachment,
  ConfluenceAttachmentsResponse,
  ConfluenceFooterCommentsResponse,
  ConfluencePage,
  ConfluencePropertiesResponse,
  ConfluenceProperty,
  ConfluenceSpacesResponse,
} from "./confluence-interfaces.js";
import {
  EntityMetadataSchema,
  TaskTrackerPartialWriteError,
} from "../task-tracker/task-tracker.js";
import type {
  Attachment,
  Comment,
  CreateEpicInput,
  CreateInitiativeInput,
  CreateTechnicalDesignInput,
  CreateTicketInput,
  EntityMetadata,
  Epic,
  EpicProgress,
  Initiative,
  TaskTracker,
  TechnicalDesign,
  Ticket,
  TrackerUser,
  UpdateEpicInput,
  UpdateInitiativeInput,
  UpdateTechnicalDesignInput,
  UpdateTechnicalDesignOptions,
  UpdateTicketInput,
} from "../task-tracker/task-tracker.js";

const metadataExpandTitle = "LLM Context";
const issueFields = "summary,status,statusCategory,labels,assignee,description,issuelinks,updated";
const ticketFields = `${issueFields},attachment,reporter,issuetype`;
const ideaIssueType = "Idea";
const jpdProjectType = "product_discovery";
const deliveryLinkOutward = "implements";
const footerCommentConcurrency = 4
const tddMetadataPropertyKey = "flight-rules-metadata";

// Anchored to the full pathname so only an exact `/file/<uuid>/binary` matches: a
// login redirect, a trailing suffix (`/binary-invalid`), or extra path segments must
// not yield a bogus mediaUuid. Query strings live outside the pathname, so the real
// media URL (`.../file/<uuid>/binary?token=...`) still matches.
const mediaFilePath = /^\/file\/([0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12})\/binary$/;
// Base for resolving a relative Location; absolute Jira media URLs keep their own origin.
const mediaLocationBase = "https://media.invalid/";
// The form an image reads back as when its filename is unknown: the UUID already addresses the file.
const mediaUuidReference = /\]\(attachment:([0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12})\)/g;

const JiraUploadedAttachmentSchema = z.object({
  id: z.union([z.string(), z.number()]).transform(String),
  filename: z.string(),
  mimeType: z.string(),
  size: z.number().optional(),
});
const JiraUploadedAttachmentsSchema = z.array(JiraUploadedAttachmentSchema);
type JiraUploadedAttachment = z.infer<typeof JiraUploadedAttachmentSchema>;

const ConfluenceUploadedAttachmentsSchema = z.object({
  results: z.array(
    z.object({
      id: z.union([z.string(), z.number()]).transform(String),
      title: z.string(),
      extensions: z
        .object({
          mediaType: z.string().optional(),
          fileSize: z.number().optional(),
          fileId: z.string().optional(),
        })
        .optional(),
    }),
  ),
});

const adfDocValidator = (value: unknown): value is AdfDocNode =>
  typeof value === "object" &&
  value !== null &&
  "type" in value &&
  value.type === "doc" &&
  "content" in value &&
  Array.isArray(value.content) &&
  value.content.every(
    (node: unknown) =>
      typeof node === "object" && node !== null && "type" in node && typeof node.type === "string",
  );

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
export class JiraTaskTracker implements TaskTracker {
  private readonly client: JiraClient;
  private readonly confluence: ConfluenceClient;
  private readonly project: string;
  private readonly jpdProject: string | undefined;
  private readonly confluenceSpaceKey: string | undefined;
  private readonly metadata: AdfMetadataService = new JiraAdfMetadataService();
  private readonly bodyFormat: MarkdownAdfConverter = markdownAdfConverter;
  private readonly mimeTypes: MimeTypeResolver = new ExtensionMimeTypeResolver();
  private readonly mappedLoader: MappedTicketLoader;
  private readonly mappedTickets: MappedTicketReader;
  private readonly mappedWriter: MappedTicketWriter;
  private issueTypes: { id: string; name: string }[] | undefined;
  private blocksLinkType: string | undefined;
  private deliveryLinkType: string | undefined;
  private confluenceSpaceId: string | undefined;
  private jpdProjectVerified = false;
  private footerRequestsInFlight = 0;
  private readonly footerRequestWaiters: Array<() => void> = [];

  constructor(config: JiraTrackerConfig) {
    this.client = new JiraClient({ host: config.host, email: config.email, token: config.token });
    this.confluence = new ConfluenceClient({
      host: config.host,
      email: config.email,
      token: config.token,
    });
    this.mappedLoader = new FieldMappedTicketLoader({
      client: this.client,
      site: config.host,
      store: config.ticketShapes ?? new FileTicketShapeStore(),
    });
    this.mappedTickets = new FieldMappedTicketReader({ loader: this.mappedLoader });
    this.mappedWriter = new FieldMappedTicketWriter({
      loader: this.mappedLoader,
      client: this.client,
    });
    this.project = config.project;
    this.jpdProject = config.jpdProject;
    this.confluenceSpaceKey = config.confluenceSpaceKey;
  }

  async createEpic(input: CreateEpicInput): Promise<Epic> {
    const issuetype = await this.resolveIssueType("Epic");
    const description = this.metadata.splice(
      this.bodyFormat.toAdf(input.body),
      input.metadata ?? {},
    );

    const created = await this.client.request<JiraCreatedIssue>("POST", "/issue", {
      fields: {
        project: { key: this.project },
        issuetype: { name: issuetype },
        summary: input.title,
        description,
        labels: input.labels,
      },
    });

    try {
      return await this.getEpic(created.key);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id: created.key, cause });
    }
  }

  async getEpic(id: string): Promise<Epic> {
    return (await this.loadEpic(id)).epic;
  }

  async getEpicProgress(id: string): Promise<EpicProgress> {
    const { issue, epic } = await this.loadEpic(id);
    return { id, title: epic.title, status: this.ticketStatus(issue), childIssues: epic.childIssues };
  }

  async createTicket(input: CreateTicketInput): Promise<Ticket> {
    const issuetype = await this.resolveTicketIssueType(input);
    const baseFields = {
      project: { key: this.project },
      issuetype: { name: issuetype },
      summary: input.title,
      labels: input.labels,
      ...(input.epicId !== undefined ? { parent: { key: input.epicId } } : {}),
      ...(input.assignee !== undefined ? { assignee: { accountId: input.assignee } } : {}),
    };
    const plan = await this.mappedWriter.planCreate({
      target: { project: this.project, issueTypeName: issuetype, issueTypeId: await this.issueTypeId(issuetype) },
      body: input.body,
      supplied: [...Object.keys(baseFields), "description"],
    });
    const description = this.metadata.splice(
      this.bodyFormat.toAdf(plan?.description ?? input.body),
      {
        ...input.metadata,
        ...(input.repository !== undefined ? { repository: input.repository } : {}),
      },
    );

    const created = await this.client.request<JiraCreatedIssue>("POST", "/issue", {
      fields: { ...baseFields, description, ...plan?.fields },
    });

    try {
      return await this.getTicket(created.key);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id: created.key, cause });
    }
  }

  async getTicket(id: string): Promise<Ticket> {
    const [issue, blocksLinkType] = await Promise.all([
      this.client.request<JiraIssue>("GET", `/issue/${id}`, undefined, { fields: ticketFields }),
      this.resolveBlocksLinkType(),
    ]);
    const ticket = this.mapTicket(issue, blocksLinkType);
    const mapped = await this.mappedTickets.read(issue, ticket.body);
    if (mapped === undefined) return ticket;

    return {
      ...ticket,
      body: mapped.body,
      ...(mapped.bodyFormat === undefined ? {} : { bodyFormat: mapped.bodyFormat }),
      ...(mapped.warnings.length === 0 ? {} : { warnings: mapped.warnings }),
    };
  }

  async getTicketStatus(id: string): Promise<string> {
    const issue = await this.client.request<JiraIssue>("GET", `/issue/${id}`, undefined, { fields: "status,statusCategory" });

    return this.ticketStatus(issue);
  }

  async getTicketFormatSignals(
    id: string,
  ): Promise<{ issueType: string; metadata: EntityMetadata; bodyFormat?: BodyFormat | undefined }> {
    const issue = await this.client.request<JiraIssue>("GET", `/issue/${id}`, undefined, {
      fields: "issuetype,description",
    });
    const mapping = this.mappedLoader.mappingFor({
      project: id.slice(0, id.lastIndexOf("-")),
      issueTypeName: issue.fields.issuetype?.name,
      issueTypeId: issue.fields.issuetype?.id,
    });

    return {
      issueType: issue.fields.issuetype?.name ?? "unknown",
      metadata: this.parseMetadata(issue),
      ...(mapping?.format === undefined ? {} : { bodyFormat: mapping.format }),
    };
  }

  async getNewTicketBodyFormat(input: Pick<CreateTicketInput, "kind" | "kindInferred">): Promise<BodyFormat | undefined> {
    const issuetype = await this.resolveTicketIssueType(input);

    return this.mappedLoader.mappingFor({
      project: this.project,
      issueTypeName: issuetype,
      issueTypeId: await this.issueTypeId(issuetype),
    })?.format;
  }

  async linkTicketToEpic(ticketId: string, epicId: string): Promise<void> {
    const issue = await this.client.request<JiraIssue>("GET", `/issue/${ticketId}`, undefined, {
      fields: "parent",
    });
    if (issue.fields.parent?.key === epicId) return;

    await this.client.request("PUT", `/issue/${ticketId}`, { fields: { parent: { key: epicId } } });
  }

  async getTicketEpicId(ticketId: string): Promise<string | null> {
    const issue = await this.client.request<JiraIssue>("GET", `/issue/${ticketId}`, undefined, {
      fields: "parent",
    });
    return issue.fields.parent?.key ?? null;
  }

  async blockTicket(ticketId: string, blockedById: string): Promise<void> {
    if (ticketId === blockedById) throw new Error("a ticket cannot block itself");

    const blocksLinkType = await this.resolveBlocksLinkType();
    const links = await this.issueLinks(ticketId);
    const alreadyBlocked = links.some(
      (link) => link.type.name === blocksLinkType && link.inwardIssue?.key === blockedById,
    );
    if (alreadyBlocked) return;

    // On POST, Jira applies the outward description ("blocks") to inwardIssue, so the blocker goes inward.
    await this.client.request("POST", "/issueLink", {
      type: { name: blocksLinkType },
      inwardIssue: { key: blockedById },
      outwardIssue: { key: ticketId },
    });
  }

  async unblockTicket(ticketId: string, blockedById: string): Promise<void> {
    const blocksLinkType = await this.resolveBlocksLinkType();
    const links = await this.issueLinks(ticketId);
    const link = links.find(
      (candidate) =>
        candidate.type.name === blocksLinkType && candidate.inwardIssue?.key === blockedById,
    );
    if (link?.id === undefined) return;

    await this.client.request("DELETE", `/issueLink/${link.id}`);
  }

  async transitionTicket(ticketId: string, status: string): Promise<void> {
    const response = await this.fetchTransitions(ticketId);
    const match = response.transitions.find(
      (transition) => transition.to.name.toLowerCase() === status.toLowerCase(),
    );
    if (match === undefined) {
      const available = response.transitions.map((transition) => transition.to.name).join(", ");
      throw new Error(
        `No transition to status "${status}" is available for ${ticketId} from its current status (available: ${available})`,
      );
    }
    await this.client.request("POST", `/issue/${ticketId}/transitions`, {
      transition: { id: match.id },
    });
  }

  async closeEpic(id: string): Promise<void> {
    const response = await this.fetchTransitions(id);
    const done = response.transitions.filter((transition) => transition.to.statusCategory?.key === "done");
    const [only, ...others] = done;
    if (only === undefined || others.length > 0) {
      throw new EpicCloseTransitionError({
        epicId: id,
        doneTransitions: done.length,
        available: response.transitions.map((transition) => transition.to.name),
      });
    }
    await this.client.request("POST", `/issue/${id}/transitions`, { transition: { id: only.id } });
  }

  async listTransitions(ticketId: string): Promise<string[]> {
    const response = await this.fetchTransitions(ticketId);
    return response.transitions.map((transition) => transition.to.name);
  }

  /**
   * Jira's `add`/`remove` label verbs are set operations, so the write is
   * atomic against whatever labels the issue already has — no read first.
   */
  async addLabel(ticketId: string, label: string): Promise<void> {
    await this.client.request("PUT", `/issue/${ticketId}`, {
      update: { labels: [{ add: label }] },
    });
  }

  async removeLabel(ticketId: string, label: string): Promise<void> {
    await this.client.request("PUT", `/issue/${ticketId}`, {
      update: { labels: [{ remove: label }] },
    });
  }

  async updateEpicMetadata(epicId: string, patch: Partial<EntityMetadata>): Promise<void> {
    await this.spliceDescriptionMetadata(epicId, patch);
  }

  async updateTicketMetadata(ticketId: string, patch: Partial<EntityMetadata>): Promise<void> {
    await this.spliceDescriptionMetadata(ticketId, patch);
  }

  async updateTddMetadata(tddId: string, patch: Partial<EntityMetadata>): Promise<void> {
    const existing = await this.tddMetadataProperty(tddId);
    const merged: Record<string, unknown> = { ...(existing?.value ?? {}) };
    Object.entries(patch).forEach(([key, value]) => {
      if (value !== undefined) merged[key] = value;
    });

    if (existing === undefined) {
      await this.confluence.request("POST", `/pages/${tddId}/properties`, {
        key: tddMetadataPropertyKey,
        value: merged,
      });
      return;
    }

    await this.confluence.request("PUT", `/pages/${tddId}/properties/${existing.id}`, {
      key: tddMetadataPropertyKey,
      value: merged,
      version: { number: (existing.version?.number ?? 1) + 1 },
    });
  }

  async updateEpicDescription(epicId: string, input: UpdateEpicInput): Promise<Epic> {
    await this.replaceIssueBody(epicId, input);
    try {
      return await this.getEpic(epicId);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id: epicId, cause });
    }
  }

  async updateTicketDescription(ticketId: string, input: UpdateTicketInput): Promise<Ticket> {
    await this.replaceIssueBody(ticketId, input, { mappedSections: true });
    try {
      return await this.getTicket(ticketId);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id: ticketId, cause });
    }
  }

  async updateInitiativeDescription(
    initiativeId: string,
    input: UpdateInitiativeInput,
  ): Promise<Initiative> {
    // Initiatives (JPD Ideas) carry no entity-metadata block, so the body is
    // written straight through without a metadata re-merge.
    const media = await this.issueMedia(initiativeId, input.body);
    const fields: Record<string, unknown> = { description: this.bodyFormat.toAdf(input.body, media) };
    if (input.title !== undefined) fields["summary"] = input.title;
    await this.client.request("PUT", `/issue/${initiativeId}`, { fields });
    try {
      return await this.getInitiative(initiativeId);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id: initiativeId, cause });
    }
  }

  async createInitiative(input: CreateInitiativeInput): Promise<Initiative> {
    const projectKey = await this.ensureJpdProject();

    const created = await this.client.request<JiraCreatedIssue>("POST", "/issue", {
      fields: {
        project: { key: projectKey },
        issuetype: { name: ideaIssueType },
        summary: input.title,
        description: this.bodyFormat.toAdf(input.body),
      },
    });

    try {
      return await this.getInitiative(created.key);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id: created.key, cause });
    }
  }

  async getInitiative(id: string): Promise<Initiative> {
    const idea = await this.client.request<JiraIssue>("GET", `/issue/${id}`, undefined, {
      fields: "summary,description,issuelinks",
    });
    const deliveryLinkType = await this.resolveDeliveryLinkType();
    const epicKeys = this.deliveryLinkedKeys(idea.fields.issuelinks ?? [], deliveryLinkType);
    const epics = await Promise.all(
      epicKeys.map(async (key) => {
        const epic = await this.client.request<JiraIssue>("GET", `/issue/${key}`, undefined, {
          fields: "summary",
        });
        return { id: epic.key, title: epic.fields.summary };
      }),
    );

    return {
      id: idea.key,
      size: "initiative",
      title: idea.fields.summary,
      body: this.extractBody(idea.fields.description),
      epics,
    };
  }

  async linkEpicToInitiative(epicId: string, initiativeId: string): Promise<void> {
    const deliveryLinkType = await this.resolveDeliveryLinkType();
    const links = await this.issueLinks(initiativeId);
    const alreadyLinked = links.some(
      (link) =>
        link.type.name === deliveryLinkType &&
        (link.outwardIssue?.key === epicId || link.inwardIssue?.key === epicId),
    );
    if (alreadyLinked) return;

    // Idea outward, epic inward: the reverse still creates the link, but JPD's Delivery rollup will not surface it.
    await this.client.request("POST", "/issueLink", {
      type: { name: deliveryLinkType },
      outwardIssue: { key: initiativeId },
      inwardIssue: { key: epicId },
    });
  }

  async createTechnicalDesign(input: CreateTechnicalDesignInput): Promise<TechnicalDesign> {
    const spaceId = await this.resolveConfluenceSpaceId();
    // Jira epic ids are keys (e.g. "PROJ-1"), not numbers, so the epic key is
    // stored as a string alongside the entity metadata rather than in the
    // numeric `epicId` metadata field.
    const propertyValue: Record<string, unknown> = { ...input.metadata, epicId: input.epicId };

    const page = await this.confluence.request<ConfluencePage>("POST", "/pages", {
      spaceId,
      status: "current",
      title: input.title,
      body: {
        representation: "atlas_doc_format",
        value: JSON.stringify(this.bodyFormat.toAdf(this.withoutTitleHeading(input.body, input.title))),
      },
    });

    try {
      await this.confluence.request("POST", `/pages/${page.id}/properties`, {
        key: tddMetadataPropertyKey,
        value: propertyValue,
      });
      await this.updateEpicMetadata(input.epicId, { tddId: Number(page.id) });
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id: page.id, cause });
    }

    return this.mapTechnicalDesign(page, input.body, propertyValue);
  }

  async updateTechnicalDesign(
    id: string,
    input: UpdateTechnicalDesignInput,
    options: UpdateTechnicalDesignOptions = {},
  ): Promise<TechnicalDesign> {
    const current = await this.confluence.request<ConfluencePage>("GET", `/pages/${id}`, undefined, {
      "body-format": "atlas_doc_format",
    });
    const title = input.title ?? current.title;
    const existingAdf = current.body?.atlas_doc_format?.value;
    if (input.body === undefined && existingAdf === undefined) {
      throw new Error(`Page ${id} has no ADF body to keep; pass a body with the new title`);
    }
    const media =
      input.body === undefined ? {} : this.mediaLookup(id, await this.pageAttachments(id), options.uploaded);
    const value =
      input.body === undefined
        ? (existingAdf ?? "")
        : JSON.stringify(this.bodyFormat.toAdf(this.withoutTitleHeading(input.body, title), media));

    await this.confluence.request("PUT", `/pages/${id}`, {
      id,
      status: "current",
      title,
      body: { representation: "atlas_doc_format", value },
      version: { number: (current.version?.number ?? 1) + 1 },
    });

    try {
      return await this.getTechnicalDesign(id);
    } catch (cause) {
      throw new TaskTrackerPartialWriteError({ id, cause });
    }
  }

  async getTechnicalDesign(id: string): Promise<TechnicalDesign> {
    const [page, property, comments, attachments] = await Promise.all([
      this.confluence.request<ConfluencePage>("GET", `/pages/${id}`, undefined, {
        "body-format": "atlas_doc_format",
      }),
      this.tddMetadataProperty(id),
      this.footerComments(id),
      this.pageAttachments(id),
    ]);
    const body =
      this.readAdfBody(page, this.mediaLookup(id, attachments)) ??
      (await this.readStorageBody(id));
    return this.mapTechnicalDesign(
      page,
      body,
      property?.value ?? {},
      comments,
      attachments.map((attachment) => this.mapPageAttachment(attachment)),
    );
  }

  assertTechnicalDesignAttachments(): void {}

  /**
   * Uploads a file to a Confluence page. v2 has no upload endpoint, so this goes through v1;
   * the response's `extensions.fileId` is the media id an inline ADF node addresses it by.
   */
  async addTechnicalDesignAttachment(id: string, filePath: string): Promise<Attachment> {
    const filename = basename(filePath);
    const file = new File([readFileSync(filePath)], filename, {
      type: this.mimeTypes.forFilename(filename),
    });

    const uploaded = ConfluenceUploadedAttachmentsSchema.parse(
      await this.confluence.upload<unknown>(`/content/${id}/child/attachment`, [file]),
    );
    const attachment = uploaded.results[0];
    if (attachment === undefined) {
      throw new Error(`Confluence accepted the upload of ${filename} to page ${id} but returned no attachment`);
    }

    return {
      id: attachment.id,
      filename: attachment.title,
      mimeType: attachment.extensions?.mediaType ?? file.type,
      ...(attachment.extensions?.fileSize !== undefined ? { size: attachment.extensions.fileSize } : {}),
      ...(attachment.extensions?.fileId !== undefined ? { mediaUuid: attachment.extensions.fileId } : {}),
    };
  }

  async addTechnicalDesignComment(id: string, body: string): Promise<Comment> {
    const created = await this.confluence.request<ConfluenceFooterComment>(
      "POST",
      "/footer-comments",
      {
        pageId: id,
        body: {
          representation: "atlas_doc_format",
          value: JSON.stringify(this.bodyFormat.toAdf(body)),
        },
      },
    );
    return this.mapFooterComment(created, body);
  }

  async addComment(entityId: string, body: string): Promise<Comment> {
    const media = await this.issueMedia(entityId, body);
    const comment = await this.client.request<JiraComment>("POST", `/issue/${entityId}/comment`, {
      body: this.bodyFormat.toAdf(body, media),
    });
    return {
      id: comment.id,
      body,
      author: comment.author?.displayName ?? "",
      createdAt: comment.created,
      updatedAt: comment.updated,
    };
  }

  /**
   * Uploads a file as a native Jira attachment and resolves the media UUID that
   * inline ADF media nodes address it by; Jira only reveals that UUID in the
   * redirect it issues for the attachment's content URL.
   */
  async addAttachment(ticketId: string, filePath: string): Promise<Attachment> {
    const filename = basename(filePath);
    const file = new File([readFileSync(filePath)], filename, {
      type: this.mimeTypes.forFilename(filename),
    });

    const uploaded = JiraUploadedAttachmentsSchema.parse(
      await this.client.upload<unknown>(`/issue/${ticketId}/attachments`, [file]),
    );
    const attachment = uploaded[0];
    if (attachment === undefined) {
      throw new Error(
        `Jira accepted the upload of ${filename} to ${ticketId} but returned no attachment`,
      );
    }

    return this.mapAttachment(attachment, await this.resolveMediaUuid(attachment.id));
  }

  async getUsers(): Promise<TrackerUser[]> {
    const users = await this.client.request<JiraAssignableUser[]>(
      "GET",
      "/user/assignable/search",
      undefined,
      {
        project: this.project,
        maxResults: 100,
      },
    );
    return users.map((user) => ({ accountId: user.accountId, displayName: user.displayName }));
  }

  async ping(options?: { signal?: AbortSignal }): Promise<void> {
    if (options?.signal === undefined) await this.client.request("GET", "/myself");
    else await this.client.request("GET", "/myself", undefined, undefined, options.signal);
  }

  private async searchChildren(epicKey: string): Promise<Ticket[]> {
    const [page, blocksLinkType] = await Promise.all([
      this.client.request<JiraSearchResponse>("GET", "/search/jql", undefined, {
        jql: `parent = ${epicKey}`,
        fields: ticketFields,
        maxResults: 100,
      }),
      this.resolveBlocksLinkType(),
    ]);
    return page.issues.map((issue) => this.mapTicket(issue, blocksLinkType));
  }

  private async loadEpic(id: string): Promise<{ issue: JiraIssue; epic: Epic }> {
    const issue = await this.client.request<JiraIssue>("GET", `/issue/${id}`, undefined, {
      fields: issueFields,
    });
    const childIssues = await this.searchChildren(issue.key);

    const epic: Epic = {
      id: issue.key,
      size: "epic",
      status: issue.fields.status?.name ?? "unknown",
      labels: issue.fields.labels ?? [],
      title: issue.fields.summary,
      body: this.extractBody(issue.fields.description),
      childIssues,
      comments: [],
      metadata: this.parseMetadata(issue),
      updatedAt: issue.fields.updated ?? "",
    };
    return { issue, epic };
  }

  /** A done-category status reads as `closed` whatever the workflow calls it; the classifier is the only interpreter. */
  private ticketStatus(issue: JiraIssue): string {
    if (issue.fields.status?.statusCategory?.key === "done") return "closed";
    return issue.fields.status?.name ?? "unknown";
  }

  private mapTicket(issue: JiraIssue, blocksLinkType: string): Ticket {
    const { blockedBy, blocking } = this.blockingLinks(
      issue.fields.issuelinks ?? [],
      blocksLinkType,
    );
    const metadata = this.parseMetadata(issue);
    return {
      id: issue.key,
      size: "ticket",
      status: this.ticketStatus(issue),
      labels: issue.fields.labels ?? [],
      title: issue.fields.summary,
      body: this.extractBody(issue.fields.description),
      comments: [],
      assignee: issue.fields.assignee?.accountId ?? null,
      attachments: this.mapAttachments(issue.fields.attachment ?? []),
      reporter: issue.fields.reporter?.accountId ?? null,
      issueType: issue.fields.issuetype?.name ?? "unknown",
      blockedBy,
      blocking,
      repository: StoredRepositorySchema.parse(metadata.repository),
      metadata,
      updatedAt: issue.fields.updated ?? "",
    };
  }

  private mapAttachment(uploaded: JiraUploadedAttachment, mediaUuid: string): Attachment {
    return {
      id: uploaded.id,
      filename: uploaded.filename,
      mimeType: uploaded.mimeType,
      ...(uploaded.size !== undefined ? { size: uploaded.size } : {}),
      mediaUuid,
    };
  }

  private mapAttachments(attachments: JiraAttachment[]): Attachment[] {
    return attachments.map((attachment) => ({
      id: attachment.id,
      filename: attachment.filename ?? "",
      mimeType: attachment.mimeType ?? "application/octet-stream",
      ...(attachment.size !== undefined ? { size: attachment.size } : {}),
    }));
  }

  private blockingLinks(
    links: JiraIssueLink[],
    blocksLinkType: string,
  ): { blockedBy: string[]; blocking: string[] } {
    const blockedBy: string[] = [];
    const blocking: string[] = [];
    links.forEach((link) => {
      if (link.type.name !== blocksLinkType) return;
      // An issue's own link list names the partner by this issue's side: outwardIssue is what this issue blocks, inwardIssue is what blocks it.
      if (link.inwardIssue !== undefined) blockedBy.push(link.inwardIssue.key);
      if (link.outwardIssue !== undefined) blocking.push(link.outwardIssue.key);
    });
    return { blockedBy, blocking };
  }

  private async replaceIssueBody(
    key: string,
    input: { body: string; title?: string | undefined; labels?: string[] | undefined },
    options: { mappedSections?: boolean } = {},
  ): Promise<void> {
    const mapped = options.mappedSections === true;
    const issue = await this.client.request<JiraIssue>("GET", `/issue/${key}`, undefined, {
      fields: mapped ? "description,issuetype" : "description",
    });
    const media = await this.issueMedia(key, input.body);
    const plan = mapped
      ? await this.mappedWriter.planEdit({ ...issue, key }, input.body, this.extractBody(issue.fields.description), media)
      : undefined;
    // Preserve the entity-metadata block: rebuild the description from the new
    // body, then splice the metadata carried on the existing description back in
    // (an edited body, read back via `get`, never carries it), so the same
    // markdown→ADF path as create runs without clobbering the LLM Context expand.
    const description = this.metadata.splice(
      this.bodyFormat.toAdf(plan?.description ?? input.body, media),
      this.parseMetadata(issue),
    );
    const fields: Record<string, unknown> = { ...plan?.fields, description };
    if (input.title !== undefined) fields["summary"] = input.title;
    if (input.labels !== undefined) fields["labels"] = input.labels;
    await this.client.request("PUT", `/issue/${key}`, { fields });
  }

  private async spliceDescriptionMetadata(
    key: string,
    patch: Partial<EntityMetadata>,
  ): Promise<void> {
    const issue = await this.client.request<JiraIssue>("GET", `/issue/${key}`, undefined, {
      fields: "description",
    });
    const current = issue.fields.description ?? this.bodyFormat.toAdf("");
    const next = this.metadata.splice(current, patch);
    await this.client.request("PUT", `/issue/${key}`, { fields: { description: next } });
  }

  private deliveryLinkedKeys(links: JiraIssueLink[], deliveryLinkType: string): string[] {
    const keys: string[] = [];
    links.forEach((link) => {
      if (link.type.name !== deliveryLinkType) return;
      const key = link.outwardIssue?.key ?? link.inwardIssue?.key;
      if (key !== undefined) keys.push(key);
    });
    return keys;
  }

  private async ensureJpdProject(): Promise<string> {
    if (this.jpdProject === undefined) {
      throw new Error("No JPD project is configured; set jpdProject to create or link initiatives");
    }
    if (!this.jpdProjectVerified) {
      const project = await this.client.request<JiraProject>("GET", `/project/${this.jpdProject}`);
      if (project.projectTypeKey !== jpdProjectType) {
        throw new Error(
          `Project ${this.jpdProject} is a "${project.projectTypeKey}" project, not a ${jpdProjectType} (JPD) project`,
        );
      }
      this.jpdProjectVerified = true;
    }
    return this.jpdProject;
  }

  private async issueLinks(ticketId: string): Promise<JiraIssueLink[]> {
    const issue = await this.client.request<JiraIssue>("GET", `/issue/${ticketId}`, undefined, {
      fields: "issuelinks",
    });
    return issue.fields.issuelinks ?? [];
  }

  private async fetchTransitions(ticketId: string): Promise<JiraTransitionsResponse> {
    // Resolved per call, not cached: only transitions reachable from the issue's current status are returned.
    return this.client.request<JiraTransitionsResponse>("GET", `/issue/${ticketId}/transitions`);
  }

  /** Follows the v2 `_links.next` cursor so every attachment is read. */
  private async pageAttachments(id: string): Promise<ConfluenceAttachment[]> {
    const results: ConfluenceAttachment[] = [];
    let cursor: string | undefined;
    do {
      const response: ConfluenceAttachmentsResponse = await this.confluence.request(
        "GET",
        `/pages/${id}/attachments`,
        undefined,
        { limit: 250, ...(cursor !== undefined ? { cursor } : {}) },
      );
      results.push(...response.results);
      const next = response._links?.next;
      cursor =
        next === undefined
          ? undefined
          : (new URL(next, this.confluence.siteBaseUrl).searchParams.get("cursor") ?? undefined);
    } while (cursor !== undefined);
    return results;
  }

  /** Confluence media nodes address a page's attachments by `fileId` within `contentId-<pageId>`. */
  private mediaLookup(
    pageId: string,
    attachments: ConfluenceAttachment[],
    uploaded: readonly Attachment[] = [],
  ): MediaLookup {
    const lookup: MediaLookup = {};
    const collection = `contentId-${pageId}`;
    for (const attachment of attachments) {
      if (attachment.fileId === undefined || attachment.fileId === "") continue;
      lookup[attachment.title] = { mediaUuid: attachment.fileId, collection };
    }
    for (const attachment of uploaded) {
      if (attachment.mediaUuid === undefined || attachment.mediaUuid === "") continue;
      lookup[attachment.filename] = { mediaUuid: attachment.mediaUuid, collection };
    }
    return lookup;
  }

  private mapPageAttachment(attachment: ConfluenceAttachment): Attachment {
    return {
      id: String(attachment.id),
      filename: attachment.title,
      mimeType: attachment.mediaType ?? "application/octet-stream",
      ...(attachment.fileSize !== undefined ? { size: attachment.fileSize } : {}),
      ...(attachment.fileId !== undefined ? { mediaUuid: attachment.fileId } : {}),
    };
  }

  /**
   * Media for the attachments a body shows inline. Only files the body names cost
   * a lookup, and the newest wins when several share a filename. One Jira serves
   * from somewhere other than its media store is left out, so its image stays
   * literal text instead of failing the write.
   */
  private async issueMedia(issueKey: string, body: string): Promise<MediaLookup> {
    if (!body.includes("![")) return {};

    const lookup: MediaLookup = {};
    for (const [, uuid] of body.matchAll(mediaUuidReference)) {
      if (uuid !== undefined) lookup[uuid] = { mediaUuid: uuid, collection: "" };
    }

    const issue = await this.client.request<JiraIssue>("GET", `/issue/${issueKey}`, undefined, {
      fields: "attachment",
    });
    const newestByName = new Map<string, JiraAttachment>();
    for (const attachment of issue.fields.attachment ?? []) {
      const { filename } = attachment;
      if (filename === undefined || !body.includes(filename)) continue;
      const known = newestByName.get(filename);
      if (known === undefined || Number(attachment.id) > Number(known.id)) newestByName.set(filename, attachment);
    }

    await Promise.all(
      [...newestByName].map(async ([filename, { id }]) => {
        const uuid = this.extractMediaUuid(await this.client.locationFor(`/attachment/content/${id}`));
        if (uuid !== undefined) lookup[filename] = { mediaUuid: uuid, collection: "" };
      }),
    );
    return lookup;
  }

  private async resolveMediaUuid(attachmentId: string): Promise<string> {
    const location = await this.client.locationFor(`/attachment/content/${attachmentId}`);
    const uuid = this.extractMediaUuid(location);
    if (uuid === undefined) {
      throw new Error(
        `Jira did not redirect attachment ${attachmentId} to a media file URL, so it cannot be embedded inline (location: ${location})`,
      );
    }
    return uuid;
  }

  // Extracts the media UUID only from a well-formed `/file/<uuid>/binary` pathname.
  // Parses the Location as a URL (absolute media URLs keep their origin; a relative
  // Location resolves against a base), then matches the anchored pathname — so an
  // unparseable Location or any other path yields undefined and is rejected by the caller.
  private extractMediaUuid(location: string): string | undefined {
    let pathname: string;
    try {
      pathname = new URL(location, mediaLocationBase).pathname;
    } catch {
      return undefined;
    }
    return mediaFilePath.exec(pathname)?.[1];
  }

  private async resolveBlocksLinkType(): Promise<string> {
    if (this.blocksLinkType === undefined) {
      const response = await this.client.request<JiraIssueLinkTypesResponse>(
        "GET",
        "/issueLinkType",
      );
      const match = response.issueLinkTypes.find((type) => type.name.toLowerCase() === "blocks");
      if (match === undefined) {
        const names = response.issueLinkTypes.map((type) => type.name).join(", ");
        throw new Error(
          `No "Blocks" issue link type is configured in this Jira instance (found: ${names})`,
        );
      }
      this.blocksLinkType = match.name;
    }
    return this.blocksLinkType;
  }

  private async resolveDeliveryLinkType(): Promise<string> {
    if (this.deliveryLinkType === undefined) {
      const response = await this.client.request<JiraIssueLinkTypesResponse>(
        "GET",
        "/issueLinkType",
      );
      const match = response.issueLinkTypes.find(
        (type) => type.outward.toLowerCase() === deliveryLinkOutward,
      );
      if (match === undefined) {
        const names = response.issueLinkTypes.map((type) => type.name).join(", ");
        throw new Error(
          `No JPD delivery link type (outward "${deliveryLinkOutward}") is available in this Jira instance (found: ${names})`,
        );
      }
      this.deliveryLinkType = match.name;
    }
    return this.deliveryLinkType;
  }

  private parseMetadata(issue: JiraIssue) {
    const description = issue.fields.description;
    return description === null || description === undefined
      ? {}
      : this.metadata.parse(description);
  }

  /** @param media filenames to uploaded media UUIDs, empty until the read path can resolve an issue's attachments. */
  private extractBody(description: AdfDocNode | null | undefined, media: MediaLookup = {}): string {
    if (description === null || description === undefined) return "";
    return this.bodyFormat.toMarkdown(
      description.content.filter((node) => !this.isMetadataNode(node)),
      media,
    );
  }

  private isMetadataNode(node: AdfNode): boolean {
    return node.type === "expand" && node.attrs?.["title"] === metadataExpandTitle;
  }

  /**
   * A bug is created as the project's Bug type. A project with no Bug type uses the one available
   * issue type its mappings list with `format: bug-report`; failing that, an inferred bug kind
   * falls back to Story and an explicit one fails.
   */
  private async resolveTicketIssueType(input: Pick<CreateTicketInput, "kind" | "kindInferred">): Promise<string> {
    if (input.kind !== "bug") return this.resolveIssueType("Story");

    const available = await this.availableIssueTypes();
    if (available.some((type) => type.toLowerCase() === "bug")) return this.resolveIssueType("Bug");

    const mapped = await this.mappedBugIssueTypes();
    if (mapped.length > 1) throw new AmbiguousBugIssueTypeError({ project: this.project, candidates: mapped });
    if (mapped[0] !== undefined) return mapped[0];

    return this.resolveIssueType(input.kindInferred === true ? "Story" : "Bug");
  }

  private async mappedBugIssueTypes(): Promise<string[]> {
    const types = await this.projectIssueTypes();
    const mapped = types.filter((type) => {
      const mapping = this.mappedLoader.mappingFor({ project: this.project, issueTypeName: type.name, issueTypeId: type.id });
      return mapping?.format === "bug-report" && mapping.issueTypes !== undefined;
    });

    return mapped.map((type) => type.name);
  }

  private async resolveIssueType(name: string): Promise<string> {
    const available = await this.availableIssueTypes();
    const match = available.find((type) => type.toLowerCase() === name.toLowerCase());
    if (match === undefined) {
      throw new Error(
        `Issue type "${name}" is not available in project ${this.project} (found: ${available.join(", ")})`,
      );
    }
    return match;
  }

  private async availableIssueTypes(): Promise<string[]> {
    return (await this.projectIssueTypes()).map((type) => type.name);
  }

  private async issueTypeId(name: string): Promise<string> {
    const found = (await this.projectIssueTypes()).find((type) => type.name === name);

    return found?.id ?? name;
  }

  private async projectIssueTypes(): Promise<{ id: string; name: string }[]> {
    if (this.issueTypes === undefined) {
      const meta = await this.client.request<JiraIssueTypesResponse>(
        "GET",
        `/issue/createmeta/${this.project}/issuetypes`,
      );
      this.issueTypes = meta.issueTypes.map((type) => ({ id: type.id, name: type.name }));
    }
    return this.issueTypes;
  }

  private async resolveConfluenceSpaceId(): Promise<string> {
    if (this.confluenceSpaceKey === undefined) {
      throw new Error(
        "No Confluence space is configured; set confluenceSpaceKey to create or fetch technical designs",
      );
    }
    if (this.confluenceSpaceId === undefined) {
      const response = await this.confluence.request<ConfluenceSpacesResponse>(
        "GET",
        "/spaces",
        undefined,
        {
          keys: this.confluenceSpaceKey,
        },
      );
      const space = response.results[0];
      if (space === undefined)
        throw new Error(`Confluence space "${this.confluenceSpaceKey}" was not found`);
      this.confluenceSpaceId = space.id;
    }
    return this.confluenceSpaceId;
  }

  private async tddMetadataProperty(pageId: string): Promise<ConfluenceProperty | undefined> {
    const response = await this.confluence.request<ConfluencePropertiesResponse>(
      "GET",
      `/pages/${pageId}/properties`,
    );
    return response.results.find((property) => property.key === tddMetadataPropertyKey);
  }

  /** Reads root footer comments, each followed depth-first by its replies. */
  private async footerComments(pageId: string): Promise<Comment[]> {
    return this.footerCommentTree(`/pages/${pageId}/footer-comments`);
  }

  private async footerCommentTree(path: string): Promise<Comment[]> {
    const subtrees = await Promise.all(
      (await this.footerCommentPages(path)).map(async (comment) => [
        this.mapFooterComment(comment),
        ...(await this.footerCommentTree(`/footer-comments/${comment.id}/children`)),
      ]),
    );
    return subtrees.flat();
  }

  /** Caps in-flight footer-comment requests across the whole traversal; slots are held only per request. */
  private async withFooterRequestSlot<T>(task: () => Promise<T>): Promise<T> {
    if (this.footerRequestsInFlight >= footerCommentConcurrency) {
      await new Promise<void>((resolve) => this.footerRequestWaiters.push(resolve));
    } else {
      this.footerRequestsInFlight += 1;
    }
    try {
      return await task();
    } finally {
      const next = this.footerRequestWaiters.shift();
      if (next === undefined) this.footerRequestsInFlight -= 1;
      else next();
    }
  }

  /** Follows the v2 `_links.next` cursor so every page is read. */
  private async footerCommentPages(path: string): Promise<ConfluenceFooterComment[]> {
    const results: ConfluenceFooterComment[] = [];
    let cursor: string | undefined;
    do {
      const response: ConfluenceFooterCommentsResponse = await this.withFooterRequestSlot(() =>
        this.confluence.request("GET", path, undefined, {
          "body-format": "atlas_doc_format",
          limit: 250,
          ...(cursor !== undefined ? { cursor } : {}),
        }),
      );
      results.push(...response.results);
      const next = response._links?.next;
      cursor =
        next === undefined
          ? undefined
          : (new URL(next, this.confluence.siteBaseUrl).searchParams.get("cursor") ?? undefined);
    } while (cursor !== undefined);
    return results;
  }

  private mapFooterComment(comment: ConfluenceFooterComment, markdown?: string): Comment {
    const timestamp = comment.version?.createdAt ?? "";
    return {
      id: String(comment.id),
      body: markdown ?? this.readAdfValue(comment.body?.atlas_doc_format?.value),
      author: comment.version?.authorId ?? "",
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  }

  private readAdfValue(raw: string | undefined): string {
    if (raw === undefined) return "";
    try {
      const doc: unknown = JSON.parse(raw);
      if (adfDocValidator(doc)) return this.bodyFormat.toMarkdown(doc.content);
    } catch {
      return raw;
    }
    return raw;
  }

  private withoutTitleHeading(body: string, title: string): string {
    const match = /^\s*#[ \t]+([^\n]*?)[ \t#]*(?:\r?\n|$)/.exec(body);
    if (match === null || match[1]?.trim().toLowerCase() !== title.trim().toLowerCase()) return body;
    return body.slice(match[0].length).replace(/^\s*\n/, "");
  }

  /** Converts the ADF body to markdown, or returns undefined when it is missing or unreadable. */
  private readAdfBody(page: ConfluencePage, media: MediaLookup = {}): string | undefined {
    const raw = page.body?.atlas_doc_format?.value;
    if (raw === undefined) return undefined;
    try {
      const doc: unknown = JSON.parse(raw);
      if (adfDocValidator(doc)) return this.bodyFormat.toMarkdown(doc.content, media);
    } catch {
      // not JSON: the caller falls back to the storage value
    }
    return undefined;
  }

  /** Pages published as storage XHTML (or with an unparseable ADF body) fall back to the storage value unchanged. */
  private async readStorageBody(id: string): Promise<string> {
    const page = await this.confluence.request<ConfluencePage>("GET", `/pages/${id}`, undefined, {
      "body-format": "storage",
    });
    return page.body?.storage?.value ?? "";
  }

  private mapTechnicalDesign(
    page: ConfluencePage,
    body: string,
    propertyValue: Record<string, unknown>,
    comments: Comment[] = [],
    attachments: Attachment[] = [],
  ): TechnicalDesign {
    const { epicId: rawEpicId, ...rest } = propertyValue;
    const metadata = EntityMetadataSchema.parse(rest);
    const epicId =
      typeof rawEpicId === "string" ? rawEpicId : rawEpicId !== undefined ? String(rawEpicId) : "";
    const webui = page._links?.webui;
    return {
      id: String(page.id),
      epicId,
      ...(webui !== undefined ? { url: `${this.confluence.siteBaseUrl}${webui}` } : {}),
      body,
      comments,
      attachments,
      metadata,
      updatedAt: page.version?.createdAt ?? "",
    };
  }
}
