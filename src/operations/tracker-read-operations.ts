import { z } from "zod";
import type { CloneLocator } from "../git/clone-locator/clone-locator.js";
import type { MergePolicySource } from "../pr/merge-policy/repository-merge-policy-source.js";
import type { OpenPullRequest, PullRequestHost } from "../pr/pull-request-host/pull-request-host.js";
import { PullRequestHostSelector } from "../pr/pull-request-host/pull-request-host-selector.js";
import type { Config } from "../shared/config.js";
import { CrossEpicEdgeFinder } from "../tasks/epic-boundary/epic-boundary.js";
import { DependencyPlannerService } from "../tasks/dependency-planner/dependency-planner.js";
import { ReviewPlanService } from "../tasks/review-plan/review-plan.js";
import { bodyFormatDetector } from "../tasks/body-sections/body-format-detector.js";
import { bodyValidationGuard, type BodyValidation } from "../tasks/body-validation/body-validation.js";
import { blobSectionSource, sectionSelector } from "../tasks/body-sections/body-sections.js";
import {
  EpicSchema,
  InitiativeSchema,
  TechnicalDesignSchema,
  TicketSchema,
  TrackerUserSchema,
  type Epic,
  type EpicProgress,
  type TaskTracker,
  type Ticket,
} from "../tasks/task-tracker/task-tracker.js";
import { edgeResult, TrackerDependencyPlanSchema } from "./tracker-dependency-plan.schema.js";
import { TrackerMissionStatusReader } from "../tasks/mission-status/mission-status-reader.js";
import { MissionStatusSchema } from "../tasks/mission-status/mission-status.schema.js";
import { LaunchTrackerIdentity } from "../hooks/mission-marker/launch-tracker-identity.js";
import { MissionRunStore } from "../tasks/mission-run/mission-run-store.js";
import { GitRepositoryRootFinder } from "../hooks/mission-marker/repository-root-finder.js";
import type { OperationDescriptor } from "./operation-registry.js";
import {
  LaunchOperationAccessPolicy,
  MapOperationRegistry,
  type OperationRegistry,
} from "./operation-registry.js";
import type { OperationEffect } from "./operation.schema.js";

const propsSchema = z.object({
  getTracker: z.custom<() => TaskTracker>((value) => typeof value === "function"),
  getPrHost: z.custom<() => PullRequestHost>((value) => typeof value === "function").optional(),
  getPrHostFor: z
    .custom<(repository: string) => PullRequestHost>((value) => typeof value === "function")
    .optional()
    .describe("A pull request host for one owner/repo, so each ticket's pull requests are read from the repository it belongs to."),
  getCloneLocator: z.custom<() => CloneLocator>((value) => typeof value === "function").optional(),
  getMergePolicySource: z.custom<(cwd: string, defaultBranch: string) => MergePolicySource>((value) => typeof value === "function").optional(),
  getConfig: z
    .custom<() => Pick<Config, "repo" | "inProgressStatus" | "inReviewStatus" | "verificationStatus" | "doneStatus" | "maxTicketsInFlight">>(
      (value) => typeof value === "function",
    )
    .optional(),
  getTrackerIdentity: z
    .custom<() => string>((value) => typeof value === "function")
    .optional()
    .describe("The tracker identity a mission run is keyed by; without it `mission-status` reports no stored run."),
  cwd: z.string().min(1).default(() => process.cwd()),
  missionRuns: z.instanceof(MissionRunStore).default(() => new MissionRunStore({ trackerIdentity: (repositoryRoot: string) => new LaunchTrackerIdentity().resolve(repositoryRoot) })),
  repositoryRoots: z.instanceof(GitRepositoryRootFinder).default(() => new GitRepositoryRootFinder()),
});

const sectionNames = [
  "problem-statement",
  "solution",
  "acceptance-criteria",
  "technical-writeup",
  "guided-walkthrough",
  "symptom",
  "environment",
  "steps-to-reproduce",
  "expected-vs-actual",
  "root-cause",
  "fixed-when",
  "evidence",
  "reproduction-notes",
] as const;
const sectionNameSet = new Set<string>(sectionNames);
const sectionName = z
  .string()
  .refine(
    (value) => sectionNameSet.has(value),
    `unknown section — expected one of: ${sectionNames.join(", ")}`,
  );
const entityInput = z.strictObject({ id: z.string().min(1) });
const ticketInput = entityInput.extend({
  section: sectionName.optional(),
});
const missionStatusInput = z.strictObject({
  scope: z.enum(["epic", "initiative"]),
  id: z.string().min(1),
});
const bodyValidationResult = z.object({
  format: z.enum(["layered-body", "bug-report"]),
  ok: z.boolean(),
  problems: z.array(z.object({ section: z.string(), message: z.string() })),
});
const withBodyValidation = { bodyValidation: bodyValidationResult.optional() };
const ticketResult = TicketSchema.extend(withBodyValidation).passthrough();
const epicResult = EpicSchema.extend({
  childIssues: z.array(ticketResult),
  ...withBodyValidation,
}).passthrough();
const initiativeResult = InitiativeSchema.extend({
  epics: z.array(z.object({ id: z.string(), title: z.string() }).passthrough()),
  ...withBodyValidation,
}).passthrough();
const tddResult = TechnicalDesignSchema.passthrough();
const sectionResult = z.object({
  id: z.string(),
  section: z.string(),
  format: z.enum(["layered-body", "bug-report"]),
  markdown: z.string().nullable(),
  items: z.array(z.object({ text: z.string(), done: z.boolean() })).optional(),
});
export const TrackerReviewPlanSchema = z.object({
  epic: z.object({ id: z.string(), title: z.string() }).optional(),
  initiative: z.object({ id: z.string(), title: z.string() }).optional(),
  defaultBranch: z.string(),
  route: z.enum(["simple", "complex", "incomplete"]),
  reasons: z.array(z.string()),
  missing: z.array(z.string()),
  blocked: z.array(
    z.object({
      ticketId: z.string(),
      title: z.string(),
      wave: z.number(),
      blockedBy: z.array(z.string()),
      pr: z
        .object({
          number: z.number(),
          url: z.string(),
          headRefName: z.string(),
          baseRefName: z.string(),
        })
        .nullable(),
    }),
  ),
  unblocksOnMerge: z.array(z.string()),
  crossEpicEdges: z.array(edgeResult),
  warnings: z.array(z.string()),
  cycles: z.array(z.string()),
});

export { TrackerDependencyPlanSchema };

export interface TrackerReadOperations {
  operations(): OperationDescriptor[];
}

/** Shares tracker reads and graph plans across Commander and programmatic hosts. */
export class DefaultTrackerReadOperations implements TrackerReadOperations {
  private readonly props: z.infer<typeof propsSchema>;

  constructor(props: z.input<typeof propsSchema>) {
    this.props = propsSchema.parse(props);
  }

  operations(): OperationDescriptor[] {
    return [
      this.descriptor(
        "ticket-get",
        "Read a ticket and optionally select one body section.",
        ["read", "network"],
        ["ticket", "get"],
        ticketInput,
        z.union([ticketResult, sectionResult]),
        (input) => this.getTicket(input),
      ),
      this.descriptor(
        "ticket-transitions",
        "List available status transitions for a ticket.",
        ["read", "network"],
        ["ticket", "transitions"],
        entityInput,
        z.object({ id: z.string(), transitions: z.array(z.string()) }),
        async ({ id }) => ({ id, transitions: await this.props.getTracker().listTransitions(id) }),
      ),
      this.descriptor(
        "users-get",
        "List users available for tracker assignment.",
        ["read", "network"],
        ["users", "get"],
        z.strictObject({}),
        z.array(TrackerUserSchema.passthrough()),
        () => this.props.getTracker().getUsers(),
      ),
      this.descriptor(
        "tdd-get",
        "Read a technical design by its tracker identifier.",
        ["read", "network"],
        ["tdd", "get"],
        entityInput,
        tddResult,
        ({ id }) => this.props.getTracker().getTechnicalDesign(id),
      ),
      this.descriptor(
        "epic-get",
        "Read an epic and its tracker fields.",
        ["read", "network"],
        ["epic", "get"],
        entityInput,
        epicResult,
        ({ id }) => this.getEpic(id),
      ),
      this.descriptor(
        "initiative-get",
        "Read an initiative and its linked epics.",
        ["read", "network"],
        ["initiative", "get"],
        entityInput,
        initiativeResult,
        ({ id }) => this.getInitiative(id),
      ),
      this.descriptor(
        "epic-plan",
        "Plan dependency waves and cross-epic edges for an epic.",
        ["read", "network", "process"],
        ["epic", "plan"],
        entityInput,
        TrackerDependencyPlanSchema,
        ({ id }) => this.planEpic(id),
      ),
      this.descriptor(
        "epic-review-plan",
        "Build the review hand-off for an epic's open pull requests.",
        ["read", "network", "process"],
        ["epic", "review-plan"],
        entityInput,
        TrackerReviewPlanSchema,
        ({ id }) => this.reviewEpic(id),
      ),
      this.descriptor(
        "initiative-plan",
        "Plan dependency waves across every epic in an initiative.",
        ["read", "network", "process"],
        ["initiative", "plan"],
        entityInput,
        TrackerDependencyPlanSchema,
        ({ id }) => this.planInitiative(id),
      ),
      this.descriptor(
        "initiative-review-plan",
        "Build the review hand-off across an initiative's epics.",
        ["read", "network", "process"],
        ["initiative", "review-plan"],
        entityInput,
        TrackerReviewPlanSchema,
        ({ id }) => this.reviewInitiative(id),
      ),
      this.descriptor(
        "mission-status",
        "Classify every ticket of an epic or initiative into the next action for a mission.",
        ["read", "network", "process"],
        ["mission", "status"],
        missionStatusInput,
        MissionStatusSchema,
        (input) => this.missionStatus(input),
      ),
    ];
  }

  registry(): OperationRegistry {
    return new MapOperationRegistry({
      operations: this.operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "network", "process"] }),
    });
  }

  private descriptor<TInput, TOutput>(
    id: string,
    description: string,
    effects: OperationEffect[],
    path: string[],
    inputSchema: z.ZodType<TInput>,
    outputSchema: z.ZodType<TOutput>,
    handler: (input: TInput) => TOutput | Promise<TOutput>,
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

  private async getTicket(input: z.infer<typeof ticketInput>) {
    const ticket = await this.props.getTracker().getTicket(input.id);
    const format = bodyFormatDetector.detect({
      body: ticket.body,
      metadata: ticket.metadata,
      issueType: ticket.issueType,
    });
    if (input.section === undefined) {
      return { ...ticket, bodyValidation: bodyValidationGuard.validate(ticket.body, format) };
    }
    return sectionSelector.select(
      input.id,
      blobSectionSource.read({ body: ticket.body, format }),
      input.section,
    );
  }

  /** A read reports the body's problems and never fails on them: tickets that predate the formats must still load. */
  private async getEpic(id: string) {
    const epic = await this.props.getTracker().getEpic(id);
    return { ...epic, bodyValidation: this.layeredValidation(epic.body) };
  }

  private async getInitiative(id: string) {
    const initiative = await this.props.getTracker().getInitiative(id);
    return { ...initiative, bodyValidation: this.layeredValidation(initiative.body) };
  }

  private layeredValidation(body: string): BodyValidation {
    return bodyValidationGuard.validate(body, "layered-body");
  }

  private async planEpic(id: string) {
    const { plan, crossEpicEdges, warnings } = await this.loadScope({ scope: "epic", id });
    return { ...plan, crossEpicEdges, warnings };
  }

  private async planInitiative(id: string) {
    const { plan, crossEpicEdges, warnings } = await this.loadScope({ scope: "initiative", id });
    return { ...plan, crossEpicEdges, warnings };
  }

  private async missionStatus(input: z.infer<typeof missionStatusInput>) {
    const { plan, crossEpicEdges, warnings, ...loaded } = await this.loadScope(input);
    const run =
      this.props.getTrackerIdentity === undefined
        ? undefined
        : this.props.missionRuns.read(
            { trackerIdentity: this.props.getTrackerIdentity(), scope: input.scope, id: input.id },
            this.props.repositoryRoots.findMain(this.props.cwd),
          );
    return new TrackerMissionStatusReader({
      getTracker: this.props.getTracker,
      ...(this.props.getPrHost === undefined ? {} : { getPrHost: this.props.getPrHost }),
      ...(this.props.getPrHostFor === undefined ? {} : { getPrHostFor: this.props.getPrHostFor }),
      ...(this.props.getCloneLocator === undefined ? {} : { getCloneLocator: this.props.getCloneLocator }),
      ...(this.props.getMergePolicySource === undefined ? {} : { getMergePolicySource: this.props.getMergePolicySource }),
      ...(this.props.getConfig === undefined ? {} : { getConfig: this.props.getConfig }),
      cwd: this.props.cwd,
    }).read({ ...loaded, kind: input.scope, plan: { waves: plan.waves, crossEpicEdges, warnings }, run: run ?? null });
  }

  private async loadScope(input: z.infer<typeof missionStatusInput>) {
    const tracker = this.props.getTracker();
    const scoped =
      input.scope === "epic"
        ? await this.loadEpicScope(tracker, input.id)
        : await this.loadInitiativeScope(tracker, input.id);
    const plan = new DependencyPlannerService(this.statusNames()).plan(
      scoped.tickets.map((ticket) => ({
        id: ticket.id,
        status: ticket.status,
        blockedBy: ticket.blockedBy,
        repository: ticket.repository,
        ...(input.scope === "initiative" ? { epicId: ticket.epicId } : {}),
      })),
    );
    const edges = new CrossEpicEdgeFinder(tracker);
    const crossEpicEdges = await edges.find(scoped.epics);
    return {
      id: input.id,
      title: scoped.title,
      epicOrder: scoped.epics.map((epic) => epic.id),
      tickets: scoped.tickets,
      plan,
      crossEpicEdges,
      warnings: edges.warnings(crossEpicEdges),
    };
  }

  private async loadEpicScope(tracker: TaskTracker, id: string) {
    const epic = await tracker.getEpicProgress(id);
    return { title: epic.title, epics: [epic], tickets: this.missionTickets([epic]) };
  }

  private async loadInitiativeScope(tracker: TaskTracker, id: string) {
    const initiative = await tracker.getInitiative(id);
    const epics = await Promise.all(initiative.epics.map((epic) => tracker.getEpicProgress(epic.id)));
    return { title: initiative.title, epics, tickets: this.missionTickets(epics) };
  }

  private missionTickets(epics: readonly EpicProgress[]) {
    return epics.flatMap((epic) =>
      epic.childIssues.map((ticket) => ({
        id: ticket.id,
        title: ticket.title,
        status: ticket.status,
        epicId: epic.id,
        repository: ticket.repository,
        blockedBy: ticket.blockedBy,
      })),
    );
  }

  private async reviewEpic(id: string) {
    const tracker = this.props.getTracker();
    const epic = await tracker.getEpic(id);
    return this.reviewPlan({ epic, epics: [epic] });
  }

  private async reviewInitiative(id: string) {
    const tracker = this.props.getTracker();
    const initiative = await tracker.getInitiative(id);
    const epics = await Promise.all(initiative.epics.map((epic) => tracker.getEpic(epic.id)));
    return this.reviewPlan({ initiative, epics });
  }

  private async reviewPlan(input: {
    epic?: Epic;
    initiative?: { id: string; title: string };
    epics: Epic[];
  }) {
    const tracker = this.props.getTracker();
    const tickets = input.epics.flatMap((epic) => epic.childIssues);
    const plan = new DependencyPlannerService(this.statusNames()).plan(this.plannerTickets(tickets));
    const { inReviewStatus } = this.props.getConfig?.() ?? {};
    const service = new ReviewPlanService();
    const ids = service.inReviewTicketIds(plan, inReviewStatus);
    const config = this.props.getConfig?.() ?? {};
    const reads = await this.readOpenPullRequests(tickets, ids, config.repo);
    const result = service.build({
      plan,
      tickets,
      pullRequests: reads.pullRequests,
      defaultBranch: reads.defaultBranch,
      defaultBranchByTicket: reads.defaultBranchByTicket,
      inReviewStatus,
    });
    const edges = new CrossEpicEdgeFinder(tracker);
    const crossEpicEdges = await edges.find(input.epics);
    return {
      ...(input.epic === undefined ? {} : { epic: { id: input.epic.id, title: input.epic.title } }),
      ...(input.initiative === undefined ? {} : { initiative: input.initiative }),
      defaultBranch: reads.defaultBranch,
      ...result,
      crossEpicEdges,
      warnings: [...reads.warnings, ...edges.warnings(crossEpicEdges)],
      cycles: plan.cycles,
    };
  }

  /**
   * Lists the open pull requests of the in-review tickets from the repository each ticket belongs to, one read
   * per repository (compared case-insensitively), concurrently. A ticket with no repository, or naming the
   * configured `repo`, belongs to the configured repository, unless a ticket names another repository: then
   * an unset ticket is left out with a warning, as the mission status does.
   *
   * A repository whose host is missing or whose read rejects does not stop the others: a warning names it and
   * its tickets are planned as having no open pull request. Only when no repository could be read at all is
   * there no default branch to judge stacking against, and the plan throws PullRequestHostUnavailableError.
   * The reported default branch is the configured repository's when it was read, otherwise that of the first
   * repository read in name order.
   */
  private async readOpenPullRequests(
    tickets: readonly Ticket[],
    ids: string[],
    configuredRepository: string | undefined,
  ): Promise<{ pullRequests: OpenPullRequest[]; defaultBranch: string; defaultBranchByTicket: Record<string, string>; warnings: string[] }> {
    const configured = configuredRepository?.toLowerCase();
    const repositoryOf = new Map(tickets.map((ticket) => [ticket.id, ticket.repository ?? null]));
    const mixed = tickets.some((ticket) => ticket.repository != null && ticket.repository.toLowerCase() !== configured);
    const warnings: string[] = [];
    const groups = new Map<string, { repository: string | null; ids: string[] }>();
    const addTo = (key: string, repository: string | null, id: string) => {
      const group = groups.get(key) ?? { repository, ids: [] };
      group.ids.push(id);
      groups.set(key, group);
    };
    for (const id of ids) {
      const repository = repositoryOf.get(id) ?? null;
      if (repository === null && mixed) {
        warnings.push(`${id}: in review with no repository while other tickets name different repositories; its repository is unset, so its pull request was not read`);
      } else if (repository === null || repository.toLowerCase() === configured) {
        addTo("", null, id);
      } else {
        addTo(repository.toLowerCase(), repository, id);
      }
    }
    if (groups.size === 0) groups.set("", { repository: null, ids: [] });

    const hosts = new PullRequestHostSelector({
      ...(this.props.getPrHost === undefined ? {} : { getPrHost: this.props.getPrHost }),
      ...(this.props.getPrHostFor === undefined ? {} : { getPrHostFor: this.props.getPrHostFor }),
      ...(configuredRepository === undefined ? {} : { repository: configuredRepository }),
    });
    const reads = await Promise.all(
      [...groups.entries()].map(async ([key, group]) => {
        const label = group.repository ?? configuredRepository ?? "the launch repository";
        try {
          const host = hosts.select(group.repository);
          if (host === undefined) throw new PullRequestHostUnavailableError("pull request host is unavailable for review planning");
          const pullRequests = group.ids.length > 0 ? await host.listOpenPullRequestsForTickets(group.ids) : [];
          return { key, ids: group.ids, pullRequests, defaultBranch: await host.defaultBranch() };
        } catch (error) {
          warnings.push(`pull requests of ${label} could not be read; its tickets are planned as having no open pull request: ${error instanceof Error ? error.message : String(error)}`);
          return { key, ids: group.ids, pullRequests: [], defaultBranch: null };
        }
      }),
    );

    const succeeded = reads.filter((read): read is typeof read & { defaultBranch: string } => read.defaultBranch !== null);
    const primary = succeeded.find((read) => read.key === "") ?? [...succeeded].sort((a, b) => (a.key < b.key ? -1 : 1))[0];
    if (primary === undefined) throw new PullRequestHostUnavailableError(`no pull request host could be read for review planning: ${warnings.join("; ")}`);
    return {
      pullRequests: reads.flatMap((read) => read.pullRequests),
      defaultBranch: primary.defaultBranch,
      defaultBranchByTicket: Object.fromEntries(succeeded.flatMap((read) => read.ids.map((id) => [id, read.defaultBranch]))),
      warnings,
    };
  }

  private plannerTickets(tickets: readonly Ticket[]) {
    return tickets.map((ticket) => ({
      id: ticket.id,
      status: ticket.status,
      blockedBy: ticket.blockedBy,
      repository: ticket.repository,
    }));
  }

  private statusNames(): { inProgressStatus?: string | undefined; inReviewStatus?: string | undefined; verificationStatus?: string | undefined; doneStatus?: string | undefined } {
    const { inProgressStatus, inReviewStatus, verificationStatus, doneStatus } = this.props.getConfig?.() ?? {};
    return { inProgressStatus, inReviewStatus, verificationStatus, doneStatus };
  }
}

export class PullRequestHostUnavailableError extends Error {
  override name = "PullRequestHostUnavailableError";
}
