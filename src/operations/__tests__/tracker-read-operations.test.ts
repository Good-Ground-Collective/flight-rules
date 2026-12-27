import { describe, expect, it, vi } from "vitest";
import type { PullRequestHost } from "../../pr/pull-request-host/pull-request-host.js";
import type {
  TaskTracker,
  Epic,
  Initiative,
  Ticket,
} from "../../tasks/task-tracker/task-tracker.js";
import type { MissionSnapshot } from "@good-ground-collective/agentic-communication-standards";
import { LaunchOperationAccessPolicy, MapOperationRegistry } from "../operation-registry.js";
import { DefaultTrackerReadOperations, PullRequestHostUnavailableError } from "../tracker-read-operations.js";

const ticket = (id: string, overrides: Partial<Ticket> = {}): Ticket => ({
  id,
  size: "ticket",
  status: "open",
  labels: [],
  title: `Ticket ${id}`,
  body: "## Acceptance Criteria\n- [x] Works",
  comments: [],
  assignee: null,
  attachments: [],
  reporter: null,
  issueType: "Story",
  blockedBy: [],
  blocking: [],
  repository: null,
  metadata: {},
  updatedAt: "2026-01-01T00:00:00Z",
  ...overrides,
});

const epic = (
  id: string,
  childIssues: Ticket[] = [],
): Epic & { trackerField: { key: string } } => ({
  id,
  size: "epic",
  status: "open",
  labels: ["epic"],
  title: `Epic ${id}`,
  body: "Epic body",
  childIssues,
  comments: [],
  metadata: {},
  updatedAt: "2026-01-01T00:00:00Z",
  trackerField: { key: `EPIC-${id}` },
});

const initiative: Initiative = {
  id: "I-1",
  size: "initiative",
  title: "Initiative 1",
  body: "Initiative body",
  epics: [
    { id: "E-1", title: "Epic E-1" },
    { id: "E-2", title: "Epic E-2" },
  ],
  metadata: {},
};

const makeTracker = (epics: Epic[] = [epic("E-1")]): TaskTracker => ({
  createEpic: vi.fn(),
  getEpic: vi.fn(async (id: string) => epics.find((item) => item.id === id) ?? epic(id)),
  getEpicProgress: vi.fn(async (id: string) => epics.find((item) => item.id === id) ?? epic(id)),
  getTicketStatus: vi.fn(),
  getTicketFormatSignals: vi.fn(),
  createTicket: vi.fn(),
  getTicket: vi.fn(async (id: string) => ticket(id)),
  linkTicketToEpic: vi.fn(),
  getTicketEpicId: vi.fn().mockResolvedValue(null),
  blockTicket: vi.fn(),
  unblockTicket: vi.fn(),
  transitionTicket: vi.fn(),
  closeEpic: vi.fn(),
  listTransitions: vi.fn().mockResolvedValue(["In Progress", "Done"]),
  addLabel: vi.fn(),
  removeLabel: vi.fn(),
  updateEpicMetadata: vi.fn(),
  updateTicketMetadata: vi.fn(),
  updateTddMetadata: vi.fn(),
  updateInitiativeMetadata: vi.fn(),
  updateEpicDescription: vi.fn(),
  updateTicketDescription: vi.fn(),
  updateInitiativeDescription: vi.fn(),
  createInitiative: vi.fn(),
  getInitiative: vi.fn().mockResolvedValue(initiative),
  linkEpicToInitiative: vi.fn(),
  createTechnicalDesign: vi.fn(),
  updateTechnicalDesign: vi.fn(),
  getTechnicalDesign: vi.fn().mockResolvedValue({
    id: "TDD-1",
    epicId: "E-1",
    body: "Design",
    comments: [],
    metadata: {},
    updatedAt: "2026-01-01T00:00:00Z",
    trackerField: "preserved",
  }),
  addComment: vi.fn(),
  addTechnicalDesignComment: vi.fn(),
  assertTechnicalDesignAttachments: vi.fn(),
  addTechnicalDesignAttachment: vi.fn(),
  addAttachment: vi.fn(),
  getUsers: vi
    .fn()
    .mockResolvedValue([
      { accountId: "acct-1", displayName: "Reviewer", trackerField: "preserved" },
    ]),
  ping: vi.fn(),
});

const makeHost = (
  open: Awaited<ReturnType<PullRequestHost["listOpenPullRequestsForTickets"]>> = [],
): PullRequestHost => ({
  createPullRequest: vi.fn(),
  commentOnPullRequest: vi.fn(),
  editPullRequest: vi.fn(),
  listOpenPullRequestsForTickets: vi.fn().mockResolvedValue(open),
  defaultBranch: vi.fn().mockResolvedValue("main"),
  pullRequestSignalsForTickets: vi.fn().mockResolvedValue([]),
  pullRequestSignals: vi.fn(),
  mergePullRequest: vi.fn(),
  requestReviewers: vi.fn(),
  listReviewThreads: vi.fn(),
  replyToReviewThread: vi.fn(),
  resolveReviewThread: vi.fn(),
  rerunReview: vi.fn(),
  updateBranch: vi.fn(),
  commits: vi.fn().mockResolvedValue([]),
});

const makeRegistry = (tracker: TaskTracker, host = makeHost()) =>
  new MapOperationRegistry({
    operations: new DefaultTrackerReadOperations({
      getTracker: () => tracker,
      getPrHost: () => host,
      getConfig: () => ({ inReviewStatus: "In Review" }),
    }).operations(),
    policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "network", "process"] }),
  });

describe("tracker read operations", () => {
  it("registers the six reads, four plans and the mission status with executable handlers", async () => {
    const tracker = makeTracker();
    const registry = makeRegistry(tracker);
    const ids = [
      "ticket-get",
      "ticket-transitions",
      "users-get",
      "tdd-get",
      "epic-get",
      "initiative-get",
      "epic-plan",
      "epic-review-plan",
      "initiative-plan",
      "initiative-review-plan",
      "mission-status",
    ];

    expect(registry.list().map(({ id }) => id)).toEqual(ids);
    await expect(registry.invoke("ticket-get", { id: "GS-7" })).resolves.toMatchObject({
      status: "success",
      data: { id: "GS-7", body: expect.any(String) },
    });
    await expect(registry.invoke("ticket-transitions", { id: "GS-7" })).resolves.toMatchObject({
      status: "success",
      data: { id: "GS-7", transitions: ["In Progress", "Done"] },
    });
    await expect(registry.invoke("users-get", {})).resolves.toMatchObject({
      status: "success",
      data: [{ accountId: "acct-1", trackerField: "preserved" }],
    });
    await expect(registry.invoke("tdd-get", { id: "TDD-1" })).resolves.toMatchObject({
      status: "success",
      data: { id: "TDD-1", trackerField: "preserved" },
    });
    await expect(registry.invoke("epic-get", { id: "E-1" })).resolves.toMatchObject({
      status: "success",
      data: { id: "E-1", trackerField: { key: "EPIC-E-1" } },
    });
    await expect(registry.invoke("initiative-get", { id: "I-1" })).resolves.toMatchObject({
      status: "success",
      data: { id: "I-1", epics: [{ id: "E-1" }, { id: "E-2" }] },
    });
    await expect(registry.invoke("epic-plan", { id: "E-1" })).resolves.toMatchObject({
      status: "success",
    });
    await expect(registry.invoke("epic-review-plan", { id: "E-1" })).resolves.toMatchObject({
      status: "success",
    });
    await expect(registry.invoke("initiative-plan", { id: "I-1" })).resolves.toMatchObject({
      status: "success",
    });
    await expect(registry.invoke("initiative-review-plan", { id: "I-1" })).resolves.toMatchObject({
      status: "success",
    });
  });

  it("rejects malformed inputs before tracker calls and returns unsupported tracker failures", async () => {
    const tracker = makeTracker();
    const registry = makeRegistry(tracker);

    await expect(registry.invoke("ticket-get", { id: "GS-7", section: "unknown" })).rejects.toThrow(
      /unknown section/,
    );
    await expect(registry.invoke("initiative-plan", { id: "I-1", extra: true })).rejects.toThrow(
      /Invalid input/,
    );
    await expect(registry.invoke("missing-route", {})).rejects.toThrow(/Unknown operation/);
    expect(tracker.getTicket).not.toHaveBeenCalled();

    const unsupported = makeTracker();
    vi.mocked(unsupported.getUsers).mockRejectedValue(
      new Error("Unsupported tracker operation: users"),
    );
    await expect(makeRegistry(unsupported).invoke("users-get", {})).resolves.toMatchObject({
      status: "error",
      error: { name: "Error", message: "Unsupported tracker operation: users" },
    });
  });

  it("reads mission status through the progress read, never the full epic read", async () => {
    const tracker = makeTracker([epic("E-1", [ticket("A", { status: "open" })])]);
    await makeRegistry(tracker).invoke("mission-status", { scope: "epic", id: "E-1" });
    expect(tracker.getEpicProgress).toHaveBeenCalledWith("E-1");
    expect(tracker.getEpic).not.toHaveBeenCalled();
  });

  it("plans waves over finished and open tickets for mission status", async () => {
    const tickets = [
      ticket("A", { status: "closed" }),
      ticket("B", { status: "closed", blockedBy: ["A"] }),
      ticket("C", { blockedBy: ["B"] }),
    ];
    const result = await makeRegistry(makeTracker([epic("E-1", tickets)])).invoke(
      "mission-status",
      { scope: "epic", id: "E-1" },
    );

    if (result.status !== "success") throw new Error("mission-status failed");
    const data = result.data as MissionSnapshot;
    expect(data.done).toMatchObject([
      { ticket: { id: "A" }, wave: 0, plannedWave: 0 },
      { ticket: { id: "B" }, wave: 0, plannedWave: 1 },
    ]);
    expect([...data.startable, ...data.blocked, ...data.inFlight, ...data.awaitingHuman]).toMatchObject([
      { ticket: { id: "C" }, wave: 0, plannedWave: 2 },
    ]);
  });

  describe("mission status close items", () => {
    const status = async (tickets: Ticket[]): Promise<MissionSnapshot> => {
      const result = await makeRegistry(makeTracker([epic("E-1", tickets)])).invoke(
        "mission-status",
        { scope: "epic", id: "E-1" },
      );
      if (result.status !== "success") throw new Error("mission-status failed");
      return result.data as MissionSnapshot;
    };
    const closeItemsOf = (data: MissionSnapshot) =>
      [...data.inFlight, ...data.done, ...data.startable, ...data.blocked].filter(
        (item) => item.action === "close",
      );
    const closeItem = (ticketId: string, code: string) =>
      expect.objectContaining({
        ticket: expect.objectContaining({ id: ticketId }),
        reasons: [expect.objectContaining({ code })],
      });

    it("reports an open epic whose tickets are all done as close/epic-complete and incomplete", async () => {
      const data = await status([ticket("A", { status: "closed" })]);
      expect(closeItemsOf(data)).toEqual([closeItem("E-1", "epic-complete")]);
      expect(data.complete).toBe(false);
    });

    it("reports a closed ticket carrying tracker-supplied status labels as close/closed-with-stale-status", async () => {
      const data = await status([ticket("A", { status: "closed", statusLabels: ["in-review"] })]);
      expect(closeItemsOf(data)).toEqual(
        expect.arrayContaining([closeItem("A", "closed-with-stale-status"), closeItem("E-1", "epic-complete")]),
      );
      expect(data.complete).toBe(false);
    });

    it("ignores a status: label on a done ticket whose tracker supplies no status labels (Jira)", async () => {
      const data = await status([
        ticket("A", { status: "Done", labels: ["status:blocked"] }),
        ticket("B", { status: "Done" }),
      ]);
      expect(closeItemsOf(data)).toEqual([closeItem("E-1", "epic-complete")]);
    });
  });

  it("aggregates initiative cycles, cross-epic warnings, and missing pull requests", async () => {
    const tracker = makeTracker([
      epic("E-1", [
        ticket("A", { blockedBy: ["B", "OUTSIDE"] }),
        ticket("B", { blockedBy: ["A"] }),
      ]),
      epic("E-2", [
        ticket("C", { status: "In Review", blockedBy: ["A"] }),
        ticket("D", { status: "In Review" }),
      ]),
    ]);
    const registry = makeRegistry(tracker);
    const plan = await registry.invoke("initiative-plan", { id: "I-1" });
    expect(plan).toMatchObject({
      status: "success",
      data: {
        cycles: ["A", "B", "C"],
        crossEpicEdges: [
          {
            ticket: "A",
            ticketEpic: "E-1",
            blockedBy: "OUTSIDE",
            blockerEpic: null,
            justification: null,
          },
          {
            ticket: "C",
            ticketEpic: "E-2",
            blockedBy: "A",
            blockerEpic: "E-1",
            justification: null,
          },
        ],
        warnings: [
          expect.stringContaining("A (epic E-1)"),
          expect.stringContaining("no justification recorded"),
        ],
      },
    });

    const review = await registry.invoke("initiative-review-plan", { id: "I-1" });
    expect(review).toMatchObject({
      status: "success",
      data: {
        initiative: { id: "I-1" },
        route: "incomplete",
        missing: ["D"],
        cycles: ["A", "B", "C"],
        crossEpicEdges: [
          expect.objectContaining({ ticket: "A", blockerEpic: null }),
          expect.objectContaining({ ticket: "C", justification: null }),
        ],
      },
    });
  });

  describe("review plan across repositories", () => {
    const hostWith = (defaultBranch: string, base: string, ticketIds: string[]): PullRequestHost => {
      const open = ticketIds.map((id) => ({
        ticket: id,
        number: Number(id.replace(/\D/g, "")) + 100,
        url: `https://example.test/pull/${id}`,
        headRefName: `feat/${id}-x`,
        baseRefName: base,
        title: `feat(${id}): x`,
      }));
      const host = makeHost();
      vi.mocked(host.defaultBranch).mockResolvedValue(defaultBranch);
      vi.mocked(host.listOpenPullRequestsForTickets).mockImplementation(async (requested) =>
        open.filter((pr) => requested.includes(pr.ticket)),
      );
      return host;
    };

    const registryFor = (
      tickets: Ticket[],
      hosts: Record<string, PullRequestHost>,
      options: { configured?: PullRequestHost; repo?: string; withoutHosts?: boolean } = {},
    ) =>
      new MapOperationRegistry({
        operations: new DefaultTrackerReadOperations({
          getTracker: () => makeTracker([epic("E-1", tickets)]),
          ...(options.configured === undefined || options.withoutHosts === true ? {} : { getPrHost: () => options.configured as PullRequestHost }),
          ...(options.withoutHosts === true
            ? {}
            : {
                getPrHostFor: (repository: string) =>
                  (hosts[repository] ?? (repository === options.repo ? options.configured : undefined)) as PullRequestHost,
              }),
          getConfig: () => ({ inReviewStatus: "In Review", ...(options.repo === undefined ? {} : { repo: options.repo }) }),
        }).operations(),
        policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "network", "process"] }),
      });

    it("reads each repository's in-review tickets only from its own host and judges stacking against its own default branch", async () => {
      const a = hostWith("main", "main", ["A-1", "B-1"]);
      const b = hostWith("trunk", "trunk", ["A-1", "B-1"]);
      const registry = registryFor(
        [
          ticket("A-1", { status: "In Review", repository: "acme/a" }),
          ticket("B-1", { status: "In Review", repository: "acme/b" }),
        ],
        { "acme/b": b },
        { configured: a, repo: "acme/a" },
      );

      const review = await registry.invoke("epic-review-plan", { id: "E-1" });

      expect(a.listOpenPullRequestsForTickets).toHaveBeenCalledWith(["A-1"]);
      expect(b.listOpenPullRequestsForTickets).toHaveBeenCalledWith(["B-1"]);
      expect(review).toMatchObject({
        status: "success",
        data: {
          route: "simple",
          reasons: [],
          blocked: [
            { ticketId: "A-1", pr: { baseRefName: "main" } },
            { ticketId: "B-1", pr: { baseRefName: "trunk" } },
          ],
        },
      });
    });

    it("leaves in-review tickets with no repository out of the read when another ticket names a different repository", async () => {
      const configured = hostWith("main", "main", ["U-1"]);
      const b = hostWith("trunk", "trunk", ["B-1"]);
      const registry = registryFor(
        [ticket("U-1", { status: "In Review" }), ticket("B-1", { status: "In Review", repository: "acme/b" })],
        { "acme/b": b },
        { configured, repo: "acme/a" },
      );

      const review = await registry.invoke("epic-review-plan", { id: "E-1" });

      expect(configured.listOpenPullRequestsForTickets).not.toHaveBeenCalled();
      expect(review).toMatchObject({ status: "success", data: { route: "incomplete", missing: ["U-1"] } });
    });

    it("plans a failing repository's tickets as having no open pull request, warns naming it, and keeps the other repository's pull requests", async () => {
      const a = hostWith("main", "main", ["A-1"]);
      const b = hostWith("trunk", "trunk", ["B-1"]);
      vi.mocked(b.listOpenPullRequestsForTickets).mockRejectedValue(new Error("rate limited"));
      const registry = registryFor(
        [
          ticket("A-1", { status: "In Review", repository: "acme/a" }),
          ticket("B-1", { status: "In Review", repository: "acme/b" }),
        ],
        { "acme/b": b },
        { configured: a, repo: "acme/a" },
      );

      const review = await registry.invoke("epic-review-plan", { id: "E-1" });

      expect(review).toMatchObject({
        status: "success",
        data: {
          defaultBranch: "main",
          blocked: [
            { ticketId: "A-1", pr: { baseRefName: "main" } },
            { ticketId: "B-1", pr: null },
          ],
          warnings: [expect.stringContaining("acme/b")],
        },
      });
    });

    it("warns naming an in-review ticket with no repository that a mixed mission leaves out", async () => {
      const b = hostWith("trunk", "trunk", ["B-1"]);
      const registry = registryFor(
        [ticket("U-1", { status: "In Review" }), ticket("B-1", { status: "In Review", repository: "acme/b" })],
        { "acme/b": b },
        { repo: "acme/a" },
      );

      const review = await registry.invoke("epic-review-plan", { id: "E-1" });

      expect(review).toMatchObject({
        status: "success",
        data: { warnings: [expect.stringMatching(/U-1.*repository is unset/)] },
      });
    });

    it("reads a repository named with different casing than config repo once, through the host for the config repo", async () => {
      const configured = hostWith("main", "main", ["A-1", "A-2"]);
      const getPrHostFor = vi.fn<(repository: string) => PullRequestHost>(() => configured);
      const registry = new MapOperationRegistry({
        operations: new DefaultTrackerReadOperations({
          getTracker: () =>
            makeTracker([
              epic("E-1", [
                ticket("A-1", { status: "In Review", repository: "Acme/API" }),
                ticket("A-2", { status: "In Review", repository: "acme/api" }),
              ]),
            ]),
          getPrHostFor,
          getConfig: () => ({ inReviewStatus: "In Review", repo: "acme/api" }),
        }).operations(),
        policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "network", "process"] }),
      });

      const review = await registry.invoke("epic-review-plan", { id: "E-1" });

      expect(getPrHostFor.mock.calls).toEqual([["acme/api"]]);
      expect(configured.listOpenPullRequestsForTickets).toHaveBeenCalledTimes(1);
      expect(configured.listOpenPullRequestsForTickets).toHaveBeenCalledWith(["A-1", "A-2"]);
      expect(configured.defaultBranch).toHaveBeenCalledTimes(1);
      expect(review).toMatchObject({ status: "success", data: { warnings: [] } });
    });

    it("reads the configured repository through the host for the config repo and never through getPrHost", async () => {
      const forConfigRepo = hostWith("main", "main", ["U-1", "A-1"]);
      const launchHost = hostWith("other", "other", ["U-1", "A-1"]);
      const getPrHost = vi.fn(() => launchHost);
      const getPrHostFor = vi.fn<(repository: string) => PullRequestHost>(() => forConfigRepo);
      const registry = new MapOperationRegistry({
        operations: new DefaultTrackerReadOperations({
          getTracker: () =>
            makeTracker([epic("E-1", [ticket("U-1", { status: "In Review" }), ticket("A-1", { status: "In Review", repository: "acme/a" })])]),
          getPrHost,
          getPrHostFor,
          getConfig: () => ({ inReviewStatus: "In Review", repo: "acme/a" }),
        }).operations(),
        policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "network", "process"] }),
      });

      const review = await registry.invoke("epic-review-plan", { id: "E-1" });

      expect(getPrHost).not.toHaveBeenCalled();
      expect(getPrHostFor.mock.calls).toEqual([["acme/a"]]);
      expect(launchHost.listOpenPullRequestsForTickets).not.toHaveBeenCalled();
      expect(review).toMatchObject({ status: "success", data: { defaultBranch: "main" } });
    });

    it("rejects with PullRequestHostUnavailableError naming both repositories when every read fails", async () => {
      const a = hostWith("main", "main", ["A-1"]);
      const b = hostWith("trunk", "trunk", ["B-1"]);
      vi.mocked(a.listOpenPullRequestsForTickets).mockRejectedValue(new Error("a down"));
      vi.mocked(b.listOpenPullRequestsForTickets).mockRejectedValue(new Error("b down"));
      const registry = registryFor(
        [ticket("A-1", { status: "In Review", repository: "acme/a" }), ticket("B-1", { status: "In Review", repository: "acme/b" })],
        { "acme/b": b },
        { configured: a, repo: "acme/a" },
      );

      const result = await registry.invoke("epic-review-plan", { id: "E-1" });

      expect(result).toMatchObject({ status: "error", error: { name: PullRequestHostUnavailableError.name } });
      expect(result).toMatchObject({ error: { message: expect.stringMatching(/acme\/a.*a down.*acme\/b.*b down/) } });
    });

    it("rejects with PullRequestHostUnavailableError for a single repository with no host", async () => {
      const registry = registryFor([ticket("A-1", { status: "In Review" })], {}, { withoutHosts: true });

      const result = await registry.invoke("epic-review-plan", { id: "E-1" });

      expect(result).toMatchObject({ status: "error", error: { name: PullRequestHostUnavailableError.name } });
    });

    it("reads in-review tickets with no repository through the configured host when no ticket names another repository", async () => {
      const configured = hostWith("main", "main", ["U-1", "A-1"]);
      const registry = registryFor(
        [ticket("U-1", { status: "In Review" }), ticket("A-1", { status: "In Review", repository: "acme/a" })],
        {},
        { configured, repo: "acme/a" },
      );

      const review = await registry.invoke("epic-review-plan", { id: "E-1" });

      expect(configured.listOpenPullRequestsForTickets).toHaveBeenCalledWith(["U-1", "A-1"]);
      expect(review).toMatchObject({ status: "success", data: { route: "simple", missing: [] } });
    });
  });
});
