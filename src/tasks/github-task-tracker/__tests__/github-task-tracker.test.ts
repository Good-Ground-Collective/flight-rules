import { TicketStatusClassifier } from "../../ticket-status/ticket-status-classifier.js";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { GitHubTaskTracker } from "../github-task-tracker.js";
import { ZodError } from "zod";
import { graphql } from "@octokit/graphql";
import { BodyMetadataService } from "../../body-metadata/body-metadata.js";
import { UnsupportedTrackerOperationError } from "../../task-tracker/unsupported-tracker-operation-error.js";
import {
  LaunchOperationAccessPolicy,
  MapOperationRegistry,
} from "../../../operations/operation-registry.js";
import { DefaultTrackerReadOperations } from "../../../operations/tracker-read-operations.js";
import type { CloneLocator } from "../../../git/clone-locator/clone-locator.js";
import type { MergePolicySource } from "../../../pr/merge-policy/repository-merge-policy-source.js";
import type { PullRequestHost } from "../../../pr/pull-request-host/pull-request-host.js";
import type { TaskTrackerPartialWriteError } from "../../task-tracker/task-tracker.js";

vi.mock("@octokit/rest", () => ({
  Octokit: vi.fn().mockImplementation(function () {
    return {
      request: vi.fn(),
      hook: { wrap: vi.fn() },
      // Defaults to no repo labels, which is the pre-existing behaviour: with
      // nothing to reuse, transitionTicket falls back to the slug it derived.
      paginate: vi.fn().mockResolvedValue([]),
      rest: {
        issues: {
          create: vi.fn(),
          get: vi.fn(),
          update: vi.fn(),
          createComment: vi.fn(),
          listComments: vi.fn(),
          listForRepo: vi.fn(),
          addLabels: vi.fn(),
          removeLabel: vi.fn(),
          listLabelsForRepo: vi.fn(),
        },
        orgs: {
          listMembers: vi.fn(),
        },
        repos: {
          get: vi.fn(),
        },
      },
    };
  }),
}));

vi.mock("@octokit/graphql", () => ({
  graphql: Object.assign(vi.fn(), {
    defaults: vi.fn().mockReturnValue(vi.fn()),
  }),
}));

const makeTracker = () => new GitHubTaskTracker({ token: "tok", owner: "acme", repo: "proj" });

const clients = (tracker: GitHubTaskTracker) => {
  // @ts-expect-error — accessing private field for test setup
  const gql = vi.mocked(tracker.gql);
  // @ts-expect-error — accessing private field for test setup
  const request = vi.mocked(tracker.octokit.request);
  // @ts-expect-error — accessing private field for test setup
  const get = vi.mocked(tracker.octokit.rest.issues.get);
  // @ts-expect-error — accessing private field for test setup
  const listComments = vi.mocked(tracker.octokit.rest.issues.listComments);
  // @ts-expect-error — accessing private field for test setup
  const update = vi.mocked(tracker.octokit.rest.issues.update);
  // @ts-expect-error — accessing private field for test setup
  const addLabels = vi.mocked(tracker.octokit.rest.issues.addLabels);
  // @ts-expect-error — accessing private field for test setup
  const removeLabel = vi.mocked(tracker.octokit.rest.issues.removeLabel);
  // @ts-expect-error — accessing private field for test setup
  const paginate = vi.mocked(tracker.octokit.paginate);
  // @ts-expect-error — accessing private field for test setup
  const listLabelsForRepo = tracker.octokit.rest.issues.listLabelsForRepo;
  return {
    gql,
    request,
    get,
    listComments,
    update,
    addLabels,
    removeLabel,
    paginate,
    listLabelsForRepo,
  };
};

const gqlOf = (tracker: GitHubTaskTracker) => clients(tracker).gql;

describe("GitHubTaskTracker construction", () => {
  it.each(["not a url", "ftp://example.com"])("rejects baseUrl %s through schema validation", (baseUrl) => {
    let caught: unknown;
    try {
      new GitHubTaskTracker({ token: "t", owner: "o", repo: "r", baseUrl });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ZodError);
    expect((caught as ZodError).issues[0]?.path).toEqual(["baseUrl"]);
  });

  it("accepts an http baseUrl", () => {
    expect(() => new GitHubTaskTracker({ token: "t", owner: "o", repo: "r", baseUrl: "http://127.0.0.1:1" })).not.toThrow();
  });
});

describe("GitHubTracker.createEpic", () => {
  beforeEach(() => vi.clearAllMocks());

  it("creates a GitHub issue and returns an Epic", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    mockCreate.mockResolvedValueOnce({
      data: {
        number: 42,
        state: "open",
        labels: [{ name: "epic" }],
        title: "My Epic",
        body: "Epic body",
        updated_at: "2026-01-01T00:00:00Z",
      },
    } as never);

    const epic = await tracker.createEpic({ title: "My Epic", body: "Epic body", labels: [] });

    expect(mockCreate).toHaveBeenCalledWith({
      owner: "acme",
      repo: "proj",
      title: "My Epic",
      body: "Epic body",
      labels: ["epic"],
    });
    expect(epic.id).toBe("42");
    expect(epic.title).toBe("My Epic");
    expect(epic.childIssues).toEqual([]);
    expect(epic.tdd).toBeUndefined();
  });
});

describe("GitHubTracker.getEpic", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns an epic with no child issues when it has no sub-issues", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockListComments = vi.mocked(tracker.octokit.rest.issues.listComments);

    mockGet.mockResolvedValueOnce({
      data: {
        number: 42,
        state: "open",
        labels: [{ name: "epic" }],
        title: "My Epic",
        body: "Epic body",
        updated_at: "2026-01-01T00:00:00Z",
        assignee: null,
      },
    } as never);

    mockListComments.mockResolvedValueOnce({ data: [] } as never);

    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);
    mockRequest.mockResolvedValue({ data: [] } as never);

    const epic = await tracker.getEpic("42");
    expect(epic.id).toBe("42");
    expect(epic.childIssues).toEqual([]);
    expect(epic.tdd).toBeUndefined();
  });
});

describe("GitHubTracker.getEpicProgress", () => {
  beforeEach(() => vi.clearAllMocks());

  const localRepository = { name: "proj", owner: { login: "acme" } };
  const foreignRepository = { name: "dash", owner: { login: "Good-Ground-Collective" } };

  const node = (number: number, state: string, labels: string[], blockers: number[] = []) => ({
    number,
    repository: localRepository,
    state,
    title: `Ticket ${number}`,
    body: "Details",
    updatedAt: "2026-01-01T00:00:00Z",
    labels: { nodes: labels.map((name) => ({ name })) },
    blockedBy: {
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes: blockers.map((blocker) => ({ number: blocker, repository: localRepository })),
    },
  });

  const epicPage = (nodes: unknown[], next: string | null = null, state = "OPEN") => ({
    repository: {
      issue: {
        title: "Mission",
        state,
        subIssues: { pageInfo: { hasNextPage: next !== null, endCursor: next }, nodes },
      },
    },
  });

  const ticketsOf = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      node(200 + i, i % 2 === 0 ? "OPEN" : "CLOSED", ["ticket"], [100 + i]),
    );

  it.each([1, 8, 16, 100])(
    "reads %i tickets with one GraphQL request and no REST request",
    async (count) => {
      const tracker = makeTracker();
      const { gql, request, get, listComments } = clients(tracker);
      gql.mockResolvedValue(epicPage(ticketsOf(count)) as never);

      const epic = await tracker.getEpicProgress("887");

      expect(gql).toHaveBeenCalledTimes(1);
      expect(request).not.toHaveBeenCalled();
      expect(get).not.toHaveBeenCalled();
      expect(listComments).not.toHaveBeenCalled();
      expect(epic.childIssues).toHaveLength(count);
    },
  );

  it.each([
    ["887", "887"],
    ["#887", "887"],
    ["acme/proj#887", "887"],
    ["other-org/dash#887", "other-org/dash#887"],
  ])("reports the epic %s under the same id getEpic uses, %s", async (input, expected) => {
    const tracker = makeTracker();
    clients(tracker).gql.mockResolvedValue(epicPage([]) as never);

    const epic = await tracker.getEpicProgress(input);

    expect(epic.id).toBe(expected);
  });

  it("reports a foreign sub-issue's tracker repository apart from its stored one", async () => {
    const tracker = makeTracker();
    const { gql } = clients(tracker);
    gql.mockResolvedValue(
      epicPage([
        node(10, "OPEN", ["ticket"]),
        { ...node(11, "OPEN", ["ticket"]), repository: foreignRepository },
      ]) as never,
    );

    const epic = await tracker.getEpicProgress("887");

    expect(
      epic.childIssues.map((child) => [child.id, child.repository, child.trackerRepository]),
    ).toEqual([
      ["10", null, undefined],
      ["Good-Ground-Collective/dash#11", null, "Good-Ground-Collective/dash"],
    ]);
  });

  it("reads a foreign sub-issue's further blocker pages from its own repository", async () => {
    const tracker = makeTracker();
    const { gql } = clients(tracker);
    const crowded = {
      ...node(30, "OPEN", ["ticket"]),
      repository: foreignRepository,
      blockedBy: {
        pageInfo: { hasNextPage: true, endCursor: "b-1" },
        nodes: [{ number: 1, repository: foreignRepository }],
      },
    };
    gql.mockResolvedValueOnce(epicPage([crowded]) as never).mockResolvedValueOnce({
      repository: {
        issue: {
          blockedBy: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [{ number: 2, repository: localRepository }],
          },
        },
      },
    } as never);

    const epic = await tracker.getEpicProgress("887");

    expect(gql.mock.calls[1]?.[1]).toEqual({
      owner: "Good-Ground-Collective",
      name: "dash",
      number: 30,
      after: "b-1",
    });
    expect(epic.childIssues[0]?.blockedBy).toEqual(["Good-Ground-Collective/dash#1", "2"]);
  });

  it("qualifies a cross-repository sub-issue and its blockers, keeping local ones bare", async () => {
    const tracker = makeTracker();
    const { gql } = clients(tracker);
    const foreign = {
      ...node(842, "OPEN", ["ticket"]),
      repository: foreignRepository,
      blockedBy: {
        pageInfo: { hasNextPage: false, endCursor: null },
        nodes: [
          { number: 3, repository: foreignRepository },
          { number: 3, repository: localRepository },
        ],
      },
    };
    gql.mockResolvedValue(epicPage([foreign, node(5, "OPEN", ["ticket"])]) as never);

    const epic = await tracker.getEpicProgress("887");

    expect(epic.childIssues.map((child) => child.id)).toEqual([
      "Good-Ground-Collective/dash#842",
      "5",
    ]);
    expect(epic.childIssues[0]?.blockedBy).toEqual(["Good-Ground-Collective/dash#3", "3"]);
  });

  it("reads a foreign epic from the repository its id names", async () => {
    const tracker = makeTracker();
    const { gql } = clients(tracker);
    gql.mockResolvedValue(epicPage([node(1, "OPEN", ["ticket"])]) as never);

    await tracker.getEpicProgress("Good-Ground-Collective/dash#898");

    expect(gql.mock.calls[0]?.[1]).toMatchObject({
      owner: "Good-Ground-Collective",
      name: "dash",
      number: 898,
    });
  });

  it("reports the epic's own issue state as its status", async () => {
    const tracker = makeTracker();
    const { gql } = clients(tracker);
    gql.mockResolvedValue(epicPage([node(1, "CLOSED", ["ticket"])], null, "CLOSED") as never);

    expect((await tracker.getEpicProgress("887")).status).toBe("closed");
  });

  it("maps title, status labels, closed state and blockers like a ticket read", async () => {
    const tracker = makeTracker();
    const { gql } = clients(tracker);
    gql.mockResolvedValue(
      epicPage([
        node(1, "CLOSED", ["ticket"]),
        node(2, "OPEN", ["ticket", "status:closed"]),
        node(3, "OPEN", ["ticket", "status:in-progress"], [1, 2]),
        node(4, "OPEN", ["ticket"]),
      ]) as never,
    );

    const epic = await tracker.getEpicProgress("887");

    expect(epic.title).toBe("Mission");
    expect(epic.childIssues.map((t) => [t.id, t.status])).toEqual([
      ["1", "closed"],
      ["2", "closed"],
      ["3", "in-progress"],
      ["4", "open"],
    ]);
    expect(epic.childIssues[2]).toMatchObject({
      title: "Ticket 3",
      blockedBy: ["1", "2"],
      blocking: [],
      comments: [],
    });
  });

  it("keeps a recorded cross-epic reason from the ticket body metadata", async () => {
    const tracker = makeTracker();
    const { gql } = clients(tracker);
    const body = new BodyMetadataService().splice("Details", {
      crossEpicReasons: { "900": "needs the shared schema" },
    });
    gql.mockResolvedValue(epicPage([{ ...node(5, "OPEN", ["ticket"], [900]), body }]) as never);

    const epic = await tracker.getEpicProgress("887");

    expect(epic.childIssues[0]?.metadata.crossEpicReasons).toEqual({
      "900": "needs the shared schema",
    });
    expect(epic.childIssues[0]?.blockedBy).toEqual(["900"]);
  });

  it.each([
    ["a stored repository", "acme/widget", "acme/widget"],
    ["a malformed stored repository", "not a slug", null],
    ["a numeric stored repository", 5, null],
    ["a list stored repository", ["acme/widget"], null],
    ["a map stored repository", { name: "acme/widget" }, null],
  ])(
    "reads %s from the ticket body metadata as the ticket's repository",
    async (_name, stored, expected) => {
      const tracker = makeTracker();
      const { gql } = clients(tracker);
      const body = new BodyMetadataService().splice("Details", { repository: stored });
      gql.mockResolvedValue(epicPage([{ ...node(5, "OPEN", ["ticket"]), body }]) as never);

      const epic = await tracker.getEpicProgress("887");

      expect(epic.childIssues[0]?.repository).toBe(expected);
    },
  );

  it.each([
    ["a closed issue", "CLOSED", ["ticket"]],
    ["an open issue labelled status:closed", "OPEN", ["ticket", "status:closed"]],
  ])(
    "keeps the first blocker page of %s and reads no further page",
    async (_name, state, labels) => {
      const tracker = makeTracker();
      const { gql, request } = clients(tracker);
      const crowded = {
        ...node(7, state, labels, [800]),
        blockedBy: {
          pageInfo: { hasNextPage: true, endCursor: "b-1" },
          nodes: [{ number: 800, repository: localRepository }],
        },
      };
      gql.mockResolvedValue(epicPage([crowded]) as never);

      const epic = await tracker.getEpicProgress("887");

      expect(gql).toHaveBeenCalledTimes(1);
      expect(request).not.toHaveBeenCalled();
      expect(epic.childIssues[0]?.blockedBy).toEqual(["800"]);
    },
  );

  describe("mission status through the tracker", () => {
    const missionStatus = async (tracker: GitHubTaskTracker) => {
      const registry = new MapOperationRegistry({
        operations: new DefaultTrackerReadOperations({ getTracker: () => tracker }).operations(),
        policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "network", "process"] }),
      });
      return registry.invoke("mission-status", { scope: "epic", id: "887" });
    };

    it.each([
      ["a closed issue", "CLOSED", ["ticket"]],
      ["an open issue labelled status:closed", "OPEN", ["ticket", "status:closed"]],
    ])(
      "looks up no cross-epic edge for %s with an external blocker",
      async (_name, state, labels) => {
        const tracker = makeTracker();
        const { gql, request } = clients(tracker);
        const crowded = {
          ...node(7, state, labels, [800]),
          blockedBy: {
            pageInfo: { hasNextPage: true, endCursor: "b-1" },
            nodes: [{ number: 800, repository: localRepository }],
          },
        };
        gql.mockResolvedValue(epicPage([crowded]) as never);

        const result = await missionStatus(tracker);

        expect(result.status).toBe("success");
        expect(gql).toHaveBeenCalledTimes(1);
        expect(request).not.toHaveBeenCalled();
      },
    );

    it("places a foreign sub-issue in its issue's repository and a local one in the configured repository", async () => {
      const tracker = makeTracker();
      const { gql } = clients(tracker);
      gql.mockResolvedValue(
        epicPage([
          node(1, "OPEN", ["ticket"]),
          { ...node(2, "OPEN", ["ticket"]), repository: foreignRepository },
        ]) as never,
      );
      const registry = new MapOperationRegistry({
        operations: new DefaultTrackerReadOperations({
          getTracker: () => tracker,
          getConfig: () => ({ repo: "acme/proj" }),
          getCloneLocator: () =>
            ({
              locate: async (repository: string) => ({
                repository,
                status: "found",
                paths: [`/clones/${repository}`],
              }),
            }) as unknown as CloneLocator,
          getMergePolicySource: () =>
            ({
              originRepository: async () => "github.com/acme/proj",
            }) as unknown as MergePolicySource,
          getPrHostFor: () =>
            ({
              defaultBranch: async () => "main",
              pullRequestSignalsForTickets: async () => [],
            }) as unknown as PullRequestHost,
          cwd: "/launch",
        }).operations(),
        policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "network", "process"] }),
      });

      const result = await registry.invoke("mission-status", { scope: "epic", id: "887" });

      expect(result.status).toBe("success");
      if (result.status !== "success") return;
      const data = result.data as Record<
        string,
        Array<{ ticket: { id: string }; repository: string | null }>
      >;
      const items = [
        "startable",
        "inFlight",
        "mergeable",
        "awaitingHuman",
        "blocked",
        "done",
      ].flatMap((key) => data[key] ?? []);
      expect(items.map((item) => [item.ticket.id, item.repository]).sort()).toEqual([
        ["1", "acme/proj"],
        ["Good-Ground-Collective/dash#2", "Good-Ground-Collective/dash"],
      ]);
      expect(JSON.stringify(result.data)).not.toContain("repository-unset");
    });

    it("carries each ticket's repository and still succeeds when one stored value is malformed", async () => {
      const tracker = makeTracker();
      const { gql } = clients(tracker);
      const stored = (value: string) =>
        new BodyMetadataService().splice("Details", { repository: value });
      gql.mockResolvedValue(
        epicPage([
          { ...node(1, "OPEN", ["ticket"]), body: stored("acme/widget") },
          { ...node(2, "OPEN", ["ticket"]), body: stored("not a slug") },
        ]) as never,
      );

      const result = await missionStatus(tracker);

      expect(result.status).toBe("success");
      if (result.status !== "success") return;
      const { awaitingHuman } = result.data as {
        awaitingHuman: Array<{ ticket: { id: string; repository: string | null } }>;
      };
      expect(awaitingHuman.map((item) => [item.ticket.id, item.ticket.repository])).toEqual([
        ["1", "acme/widget"],
        ["2", null],
      ]);
    });

    it("reports waves, a cycle and a recorded cross-epic reason from a GraphQL epic read", async () => {
      const tracker = makeTracker();
      const { gql, request, get } = clients(tracker);
      const reasoned = new BodyMetadataService().splice("Details", {
        crossEpicReasons: { "900": "needs the shared schema" },
      });
      gql.mockResolvedValue(
        epicPage([
          node(1, "CLOSED", ["ticket"], [800]),
          { ...node(2, "OPEN", ["ticket"], [900]), body: reasoned },
          node(3, "OPEN", ["ticket"], [4]),
          node(4, "OPEN", ["ticket"], [3]),
        ]) as never,
      );
      request.mockResolvedValue({
        data: { number: 700, repository_url: "https://api.github.com/repos/acme/proj" },
      } as never);
      get.mockResolvedValue({
        data: { number: 900, state: "open", labels: [], title: "Blocker", body: "" },
      } as never);

      const result = await missionStatus(tracker);

      expect(result.status).toBe("success");
      if (result.status !== "success") return;
      const data = result.data as {
        cycles: unknown;
        crossEpicEdges: unknown;
        blocked: Array<{ ticket: { id: string }; wave: number }>;
        done: Array<{ ticket: { id: string } }>;
      };
      expect(data.crossEpicEdges).toEqual([
        {
          ticket: "2",
          ticketEpic: "887",
          blockedBy: "900",
          blockerEpic: "700",
          justification: "needs the shared schema",
        },
      ]);
      expect(data.cycles).toEqual([["3", "4"]]);
      expect(data.blocked.map((item) => [item.ticket.id, item.wave])).toEqual([
        ["2", 0],
        ["3", 1],
        ["4", 1],
      ]);
      expect(data.done.map((item) => item.ticket.id)).toEqual(["1"]);
      expect(request).toHaveBeenCalledTimes(1);
    });
  });

  it("follows the pages of an epic with more than 100 tickets", async () => {
    const tracker = makeTracker();
    const { gql } = clients(tracker);
    gql
      .mockResolvedValueOnce(epicPage(ticketsOf(100), "cursor-1") as never)
      .mockResolvedValueOnce(epicPage([node(500, "OPEN", ["ticket"])]) as never);

    const epic = await tracker.getEpicProgress("887");

    expect(gql).toHaveBeenCalledTimes(2);
    expect(gql.mock.calls[1]?.[1]).toMatchObject({ after: "cursor-1", number: 887 });
    expect(epic.childIssues).toHaveLength(101);
  });

  it("follows the blocker pages of a ticket with more blockers than one page holds", async () => {
    const tracker = makeTracker();
    const { gql } = clients(tracker);
    const crowded = {
      ...node(7, "OPEN", ["ticket"], [1, 2]),
      blockedBy: {
        pageInfo: { hasNextPage: true, endCursor: "b-1" },
        nodes: [
          { number: 1, repository: localRepository },
          { number: 2, repository: localRepository },
        ],
      },
    };
    gql.mockResolvedValueOnce(epicPage([crowded]) as never).mockResolvedValueOnce({
      repository: {
        issue: {
          blockedBy: {
            pageInfo: { hasNextPage: false, endCursor: null },
            nodes: [{ number: 3, repository: localRepository }],
          },
        },
      },
    } as never);

    const epic = await tracker.getEpicProgress("887");

    expect(gql).toHaveBeenCalledTimes(2);
    expect(gql.mock.calls[1]?.[1]).toMatchObject({ after: "b-1", number: 7 });
    expect(epic.childIssues[0]?.blockedBy).toEqual(["1", "2", "3"]);
  });
});

describe("GitHubTracker.getTicketStatus", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reads only the issue: no comments, no dependency lookups", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockListComments = vi.mocked(tracker.octokit.rest.issues.listComments);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);
    mockGet.mockResolvedValue({
      data: {
        number: 9,
        state: "open",
        labels: [{ name: "ticket" }, { name: "status:closed" }],
        title: "T",
        body: "Details",
        updated_at: "2026-01-01T00:00:00Z",
        assignee: null,
        user: { login: "alice" },
        type: { name: "Issue" },
      },
    } as never);

    const status = await tracker.getTicketStatus("9");

    expect(status).toBe("closed");
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockListComments).not.toHaveBeenCalled();
    expect(mockRequest).not.toHaveBeenCalled();
  });
});

describe("GitHubTracker.getTicket", () => {
  beforeEach(() => vi.clearAllMocks());

  it("populates blockedBy and blocking from the dependency endpoints", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockListComments = vi.mocked(tracker.octokit.rest.issues.listComments);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);

    mockGet.mockResolvedValueOnce({
      data: {
        number: 7,
        state: "open",
        labels: [{ name: "ticket" }],
        title: "Fix login",
        body: "Details",
        updated_at: "2026-01-01T00:00:00Z",
        assignee: null,
        user: { login: "alice" },
        type: { name: "Bug" },
      },
    } as never);
    mockListComments.mockResolvedValueOnce({ data: [] } as never);
    mockRequest.mockImplementation((route: string) => {
      if (route.includes("/dependencies/blocked_by"))
        return Promise.resolve({
          data: [{ number: 3, repository_url: "https://api.github.com/repos/acme/proj" }],
        } as never);
      if (route.includes("/dependencies/blocking"))
        return Promise.resolve({
          data: [{ number: 9, repository_url: "https://api.github.com/repos/acme/proj" }],
        } as never);
      return Promise.resolve({ data: [] } as never);
    });

    const ticket = await tracker.getTicket("7");

    expect(ticket.blockedBy).toEqual(["3"]);
    expect(ticket.blocking).toEqual(["9"]);
    expect(ticket.reporter).toBe("alice");
    expect(ticket.issueType).toBe("Bug");
    expect(ticket.attachments).toEqual([]);
  });

  it("supplies the status: labels as statusLabels, even on a closed issue", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockListComments = vi.mocked(tracker.octokit.rest.issues.listComments);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);
    mockGet.mockResolvedValueOnce({
      data: {
        number: 8,
        state: "closed",
        labels: [{ name: "ticket" }, { name: "status:in-review" }],
        title: "T",
        body: "Details",
        updated_at: "2026-01-01T00:00:00Z",
        assignee: null,
        user: { login: "alice" },
        type: { name: "Issue" },
      },
    } as never);
    mockListComments.mockResolvedValueOnce({ data: [] } as never);
    mockRequest.mockResolvedValue({ data: [] } as never);

    const ticket = await tracker.getTicket("8");

    expect(ticket.status).toBe("closed");
    expect(ticket.statusLabels).toEqual(["in-review"]);
  });
});

describe("GitHubTracker.createTicket", () => {
  beforeEach(() => vi.clearAllMocks());

  const createdIssue = {
    data: {
      number: 7,
      state: "open",
      labels: [{ name: "ticket" }],
      title: "Standalone",
      body: "Ticket body",
      assignee: null,
      updated_at: "2026-01-01T00:00:00Z",
    },
  };

  it("sends the Bug issue type for kind bug and none otherwise", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    mockCreate.mockResolvedValue(createdIssue as never);

    await tracker.createTicket({ title: "Crash", body: "b", labels: [], kind: "bug" });
    await tracker.createTicket({ title: "Feature", body: "b", labels: [], kind: "story" });

    expect(mockCreate.mock.calls[0]?.[0]).toMatchObject({ type: "Bug" });
    expect(mockCreate.mock.calls[1]?.[0]).not.toHaveProperty("type");
  });

  it("creates the issue and warns that a given reporter was not applied", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    mockCreate.mockResolvedValue(createdIssue as never);
    const warning = [expect.stringContaining("acct-7 was not applied")];

    const ticket = await tracker.createTicket({ title: "T", body: "b", labels: [], reporter: "acct-7" });
    const epic = await tracker.createEpic({ title: "E", body: "b", labels: [], reporter: "acct-7" });
    const unreported = await tracker.createTicket({ title: "T", body: "b", labels: [] });

    expect(mockCreate).toHaveBeenCalledTimes(3);
    expect(mockCreate.mock.calls[0]?.[0]).not.toHaveProperty("reporter");
    expect(ticket.warnings).toEqual(warning);
    expect(epic.warnings).toEqual(warning);
    expect(unreported.warnings).toBeUndefined();
  });

  it("stores the repository in the body's LLM Context block", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    mockCreate.mockResolvedValue(createdIssue as never);

    await tracker.createTicket({ title: "T", body: "b", labels: [], repository: "acme/widget" });

    const sent = mockCreate.mock.calls[0]?.[0] as { body: string };
    expect(new BodyMetadataService().parse(sent.body).repository).toBe("acme/widget");
  });

  it("retries once without the type when GitHub answers 422 to a typed create", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    mockCreate
      .mockRejectedValueOnce(Object.assign(new Error("Validation Failed"), { status: 422 }))
      .mockResolvedValueOnce(createdIssue as never);

    const ticket = await tracker.createTicket({
      title: "Crash",
      body: "b",
      labels: [],
      kind: "bug",
      metadata: { kind: "bug" },
    });

    expect(ticket.id).toBe("7");
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(mockCreate.mock.calls[0]?.[0]).toMatchObject({ type: "Bug" });
    expect(mockCreate.mock.calls[1]?.[0]).not.toHaveProperty("type");
    expect(mockCreate.mock.calls[1]?.[0]).toMatchObject({
      body: expect.stringMatching(/^kind: bug$/m),
    });
  });

  it("does not retry a typed create that fails with a non-422 error", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    mockCreate.mockRejectedValueOnce(Object.assign(new Error("Server Error"), { status: 500 }));

    await expect(
      tracker.createTicket({ title: "Crash", body: "b", labels: [], kind: "bug" }),
    ).rejects.toThrow("Server Error");
    expect(mockCreate).toHaveBeenCalledOnce();
  });

  it("raises the retry's error when the untyped retry also fails", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    mockCreate
      .mockRejectedValueOnce(Object.assign(new Error("first"), { status: 422 }))
      .mockRejectedValueOnce(new Error("second"));

    await expect(
      tracker.createTicket({ title: "Crash", body: "b", labels: [], kind: "bug" }),
    ).rejects.toThrow("second");
    expect(mockCreate).toHaveBeenCalledTimes(2);
  });

  it("does not retry a 422 on a create that sent no type", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    mockCreate.mockRejectedValueOnce(
      Object.assign(new Error("Validation Failed"), { status: 422 }),
    );

    await expect(
      tracker.createTicket({ title: "Feature", body: "b", labels: [], kind: "story" }),
    ).rejects.toThrow("Validation Failed");
    expect(mockCreate).toHaveBeenCalledOnce();
  });

  it("reads issue type and stored metadata with one issue read", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    mockGet.mockResolvedValueOnce({
      data: { number: 7, body: "Details", type: { name: "Bug" } },
    } as never);

    await expect(tracker.getTicketFormatSignals("7")).resolves.toEqual({
      issueType: "Bug",
      metadata: {},
    });
    expect(mockGet).toHaveBeenCalledOnce();
  });

  it("reads the stored kind from the body's LLM Context block when the issue has no type", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    const body = new BodyMetadataService().splice("Details", { kind: "bug" });
    mockGet.mockResolvedValueOnce({ data: { number: 7, body, type: null } } as never);

    await expect(tracker.getTicketFormatSignals("7")).resolves.toEqual({
      issueType: "Issue",
      metadata: { kind: "bug" },
    });
  });

  it("links the new ticket to its epic as a sub-issue", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);

    mockCreate.mockResolvedValueOnce(createdIssue as never);
    mockRequest.mockImplementation((route: string) => {
      if (route.startsWith("GET")) return Promise.resolve({ data: [] } as never);
      return Promise.resolve({ data: {} } as never);
    });
    mockGet.mockResolvedValueOnce({ data: { id: 999, number: 7 } } as never);

    await tracker.createTicket({
      title: "Standalone",
      body: "Ticket body",
      epicId: "10",
      labels: [],
    });

    expect(mockRequest).toHaveBeenCalledWith(
      "POST /repos/{owner}/{repo}/issues/{issue_number}/sub_issues",
      { owner: "acme", repo: "proj", issue_number: 10, sub_issue_id: 999 },
    );
  });

  it("preserves the created ticket identity when linking its parent fails", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);

    mockCreate.mockResolvedValueOnce(createdIssue as never);
    mockRequest.mockRejectedValueOnce(new Error("Parent link unavailable"));

    await expect(
      tracker.createTicket({ title: "Standalone", body: "Ticket body", epicId: "10", labels: [] }),
    ).rejects.toMatchObject({
      name: "TaskTrackerPartialWriteError",
      id: "7",
      message: "Parent link unavailable",
    } satisfies Partial<TaskTrackerPartialWriteError>);
  });

  it("keeps the reporter warning when linking the parent fails", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);

    mockCreate.mockResolvedValueOnce(createdIssue as never);
    mockRequest.mockRejectedValueOnce(new Error("Parent link unavailable"));

    await expect(
      tracker.createTicket({ title: "T", body: "b", epicId: "10", labels: [], reporter: "acct-7" }),
    ).rejects.toMatchObject({
      name: "TaskTrackerPartialWriteError",
      id: "7",
      warnings: [expect.stringContaining("acct-7 was not applied")],
    });
  });

  it("creates a standalone ticket without touching the sub-issue API when no epicId is given", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);

    mockCreate.mockResolvedValueOnce(createdIssue as never);

    const ticket = await tracker.createTicket({
      title: "Standalone",
      body: "Ticket body",
      labels: [],
    });

    expect(ticket.id).toBe("7");
    expect(ticket.size).toBe("ticket");
    expect(ticket.metadata.epicId).toBeUndefined();
    expect(mockRequest).not.toHaveBeenCalled();
  });
});

describe("GitHubTracker cross-repository issues", () => {
  beforeEach(() => vi.clearAllMocks());

  const issue = (number: number, extra: Record<string, unknown> = {}) => ({
    number,
    state: "open",
    labels: [{ name: "ticket" }],
    title: `Issue ${number}`,
    body: "",
    updated_at: "2026-01-01T00:00:00Z",
    assignee: null,
    ...extra,
  });

  const repoUrl = (slug: string) => `https://api.github.com/repos/${slug}`;

  it("getEpic lists a sub-issue from another repository under its qualified id and loads it from there", async () => {
    const tracker = makeTracker();
    const { get: mockGet, listComments: mockListComments, request: mockRequest } = clients(tracker);
    mockListComments.mockResolvedValue({ data: [] } as never);
    mockGet.mockImplementation((async (params: {
      owner: string;
      repo: string;
      issue_number: number;
    }) => ({
      data: issue(params.issue_number, { title: `${params.owner}/${params.repo}` }),
    })) as never);
    mockRequest.mockImplementation(((route: string, params: { issue_number: number }) => {
      if (route.endsWith("/sub_issues") && params.issue_number === 411) {
        return Promise.resolve({
          data: [
            { number: 5, repository_url: repoUrl("acme/proj") },
            { number: 842, repository_url: repoUrl("Other-Org/dash") },
          ],
        });
      }
      return Promise.resolve({ data: [] });
    }) as never);

    const epic = await tracker.getEpic("411");

    expect(epic.childIssues.map((child) => child.id)).toEqual(["5", "Other-Org/dash#842"]);
    expect(mockGet).toHaveBeenCalledWith({ owner: "Other-Org", repo: "dash", issue_number: 842 });
    expect(epic.childIssues[1]?.title).toBe("Other-Org/dash");
  });

  it("epic-review-plan reads a foreign in-review ticket's pull requests from its own repository's host", async () => {
    const tracker = makeTracker();
    const { get: mockGet, listComments: mockListComments, request: mockRequest } = clients(tracker);
    mockListComments.mockResolvedValue({ data: [] } as never);
    mockGet.mockImplementation((async (params: { issue_number: number }) => ({
      data: issue(params.issue_number, {
        labels: [{ name: "ticket" }, { name: "status:in-review" }],
      }),
    })) as never);
    mockRequest.mockImplementation(((route: string, params: { issue_number: number }) => {
      if (route.endsWith("/sub_issues") && params.issue_number === 411) {
        return Promise.resolve({
          data: [{ number: 842, repository_url: repoUrl("Good-Ground-Collective/dash") }],
        });
      }
      return Promise.resolve({ data: [] });
    }) as never);
    const read: string[] = [];
    const hostFor = (repository: string) =>
      ({
        defaultBranch: async () => "main",
        listOpenPullRequestsForTickets: async (ids: string[]) => {
          read.push(`${repository}:${ids.join(",")}`);
          return [];
        },
      }) as unknown as PullRequestHost;
    const registry = new MapOperationRegistry({
      operations: new DefaultTrackerReadOperations({
        getTracker: () => tracker,
        getConfig: () => ({ repo: "acme/proj", inReviewStatus: "In Review" }),
        getPrHostFor: hostFor,
      }).operations(),
      policy: new LaunchOperationAccessPolicy({ allowedEffects: ["read", "network", "process"] }),
    });

    const result = await registry.invoke("epic-review-plan", { id: "411" });

    expect(result.status).toBe("success");
    expect(read).toEqual(["Good-Ground-Collective/dash:Good-Ground-Collective/dash#842"]);
  });

  it("getEpic reads every page of sub-issues", async () => {
    const tracker = makeTracker();
    const { get: mockGet, listComments: mockListComments, request: mockRequest } = clients(tracker);
    mockListComments.mockResolvedValue({ data: [] } as never);
    mockGet.mockImplementation((async (params: { issue_number: number }) => ({
      data: issue(params.issue_number),
    })) as never);
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      number: index + 1000,
      repository_url: repoUrl("acme/proj"),
    }));
    mockRequest.mockImplementation(((
      route: string,
      params: { issue_number: number; page?: number },
    ) => {
      if (route.endsWith("/sub_issues") && params.issue_number === 411) {
        return Promise.resolve({
          data:
            params.page === 1
              ? firstPage
              : [{ number: 2000, repository_url: repoUrl("acme/proj") }],
        });
      }
      return Promise.resolve({ data: [] });
    }) as never);

    const epic = await tracker.getEpic("411");

    expect(epic.childIssues).toHaveLength(101);
  });

  it("getTicket qualifies a blocker and a blocked issue that live in another repository", async () => {
    const tracker = makeTracker();
    const { get: mockGet, listComments: mockListComments, request: mockRequest } = clients(tracker);
    mockGet.mockResolvedValueOnce({ data: issue(7) } as never);
    mockListComments.mockResolvedValueOnce({ data: [] } as never);
    mockRequest.mockImplementation(((route: string) => {
      if (route.includes("/dependencies/blocked_by")) {
        return Promise.resolve({
          data: [
            { number: 3, repository_url: repoUrl("acme/proj") },
            { number: 3, repository_url: repoUrl("other-org/dash") },
          ],
        });
      }
      if (route.includes("/dependencies/blocking")) {
        return Promise.resolve({
          data: [{ number: 9, repository_url: repoUrl("other-org/dash") }],
        });
      }
      return Promise.resolve({ data: [] });
    }) as never);

    const ticket = await tracker.getTicket("7");

    expect(ticket.id).toBe("7");
    expect(ticket.blockedBy).toEqual(["3", "other-org/dash#3"]);
    expect(ticket.blocking).toEqual(["other-org/dash#9"]);
  });

  it("getTicket reads a qualified id from that repository and keeps the id qualified", async () => {
    const tracker = makeTracker();
    const { get: mockGet, listComments: mockListComments, request: mockRequest } = clients(tracker);
    mockGet.mockResolvedValueOnce({ data: issue(842) } as never);
    mockListComments.mockResolvedValueOnce({ data: [] } as never);
    mockRequest.mockResolvedValue({ data: [] } as never);

    const ticket = await tracker.getTicket("other-org/dash#842");

    expect(ticket.id).toBe("other-org/dash#842");
    expect(mockGet).toHaveBeenCalledWith({ owner: "other-org", repo: "dash", issue_number: 842 });
    expect(mockRequest).toHaveBeenCalledWith(
      "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by",
      { owner: "other-org", repo: "dash", issue_number: 842, per_page: 100, page: 1 },
    );
  });

  it("getTicket accepts the hash form of a local id", async () => {
    const tracker = makeTracker();
    const { get: mockGet, listComments: mockListComments, request: mockRequest } = clients(tracker);
    mockGet.mockResolvedValueOnce({ data: issue(7) } as never);
    mockListComments.mockResolvedValueOnce({ data: [] } as never);
    mockRequest.mockResolvedValue({ data: [] } as never);

    const ticket = await tracker.getTicket("#7");

    expect(ticket.id).toBe("7");
    expect(mockGet).toHaveBeenCalledWith({ owner: "acme", repo: "proj", issue_number: 7 });
  });

  it("getTicketEpicId qualifies a parent epic that lives in another repository", async () => {
    const tracker = makeTracker();
    const { request: mockRequest } = clients(tracker);
    mockRequest.mockResolvedValueOnce({
      data: { number: 411, repository_url: repoUrl("other-org/flight-rules") },
    } as never);

    await expect(tracker.getTicketEpicId("7")).resolves.toBe("other-org/flight-rules#411");
  });

  it("blockTicket links a blocker from another repository using its own global id", async () => {
    const tracker = makeTracker();
    const { get: mockGet, request: mockRequest } = clients(tracker);
    mockRequest.mockImplementation(((route: string) =>
      Promise.resolve({
        data: route.startsWith("GET") ? [{ number: 3, repository_url: repoUrl("acme/proj") }] : {},
      })) as never);
    mockGet.mockResolvedValueOnce({ data: { id: 777, number: 3 } } as never);

    await tracker.blockTicket("7", "other-org/dash#3");

    expect(mockGet).toHaveBeenCalledWith({ owner: "other-org", repo: "dash", issue_number: 3 });
    expect(mockRequest).toHaveBeenCalledWith(
      "POST /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by",
      { owner: "acme", repo: "proj", issue_number: 7, issue_id: 777 },
    );
  });

  it("blockTicket recognises an existing blocker from another repository", async () => {
    const tracker = makeTracker();
    const { request: mockRequest } = clients(tracker);
    mockRequest.mockResolvedValueOnce({
      data: [{ number: 3, repository_url: repoUrl("other-org/dash") }],
    } as never);

    await tracker.blockTicket("7", "other-org/dash#3");

    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it("blockTicket recognises an existing blocker whose repository is spelled differently", async () => {
    const tracker = makeTracker();
    const { request: mockRequest } = clients(tracker);
    mockRequest.mockResolvedValueOnce({
      data: [{ number: 3, repository_url: repoUrl("Other-Org/dash") }],
    } as never);

    await tracker.blockTicket("7", "other-org/dash#3");

    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it("linkTicketToEpic recognises an existing sub-issue whose repository is spelled differently", async () => {
    const tracker = makeTracker();
    const { request } = clients(tracker);
    request.mockResolvedValueOnce({
      data: [{ number: 7, repository_url: repoUrl("other-org/dash") }],
    } as never);

    await tracker.linkTicketToEpic("other-org/DASH#7", "10");

    expect(request).toHaveBeenCalledTimes(1);
  });

  it("linkTicketToEpic resolves a foreign ticket in its own repository and posts to the epic's", async () => {
    const tracker = makeTracker();
    const { get, request } = clients(tracker);
    request.mockImplementation(((route: string) =>
      Promise.resolve({ data: route.startsWith("GET") ? [] : {} })) as never);
    get.mockResolvedValueOnce({ data: { id: 999, number: 7 } } as never);

    await tracker.linkTicketToEpic("other-org/dash#7", "10");

    expect(get).toHaveBeenCalledWith({ owner: "other-org", repo: "dash", issue_number: 7 });
    expect(request).toHaveBeenCalledWith(
      "POST /repos/{owner}/{repo}/issues/{issue_number}/sub_issues",
      { owner: "acme", repo: "proj", issue_number: 10, sub_issue_id: 999 },
    );
  });

  it("unblockTicket resolves a foreign blocker in its own repository", async () => {
    const tracker = makeTracker();
    const { get, request } = clients(tracker);
    get.mockResolvedValueOnce({ data: { id: 555, number: 3 } } as never);
    request.mockResolvedValue({ data: {} } as never);

    await tracker.unblockTicket("7", "other-org/dash#3");

    expect(get).toHaveBeenCalledWith({ owner: "other-org", repo: "dash", issue_number: 3 });
    expect(request).toHaveBeenCalledWith(
      "DELETE /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by/{issue_id}",
      { owner: "acme", repo: "proj", issue_number: 7, issue_id: 555 },
    );
  });

  it("transitionTicket reuses the label casing defined by the ticket's own repository", async () => {
    const tracker = makeTracker();
    const { get, addLabels, paginate, listLabelsForRepo } = clients(tracker);
    paginate.mockResolvedValue([{ name: "status:In-Progress" }] as never);
    get.mockResolvedValueOnce({ data: { number: 7, labels: [{ name: "ticket" }] } } as never);
    addLabels.mockResolvedValue({} as never);

    await tracker.transitionTicket("other-org/dash#7", "in progress");

    expect(paginate).toHaveBeenCalledWith(
      listLabelsForRepo,
      expect.objectContaining({ owner: "other-org", repo: "dash" }),
    );
    expect(addLabels).toHaveBeenCalledTimes(1);
    expect(addLabels).toHaveBeenCalledWith({
      owner: "other-org",
      repo: "dash",
      issue_number: 7,
      labels: ["status:In-Progress"],
    });
  });

  it("getTicket reports a foreign issue's tracker repository and leaves a local ticket without the field", async () => {
    const tracker = makeTracker();
    const { get, listComments, request } = clients(tracker);
    listComments.mockResolvedValue({ data: [] } as never);
    request.mockResolvedValue({ data: [] } as never);
    get.mockImplementation((async (params: { issue_number: number }) => ({
      data: issue(params.issue_number),
    })) as never);

    const foreign = await tracker.getTicket("Other-Org/Dash#7");
    expect(foreign.trackerRepository).toBe("Other-Org/Dash");
    expect(foreign.repository).toBeNull();
    const local = await tracker.getTicket("acme/proj#7");
    expect(local.repository).toBeNull();
    expect("trackerRepository" in local).toBe(false);
    expect("trackerRepository" in (await tracker.getTicket("7"))).toBe(false);
  });

  describe("technical designs", () => {
    const created = (number: number) =>
      ({
        createDiscussion: { discussion: { number, body: "B", updatedAt: "2026-01-01T00:00:00Z" } },
      }) as never;

    it("createTechnicalDesign for a foreign epic creates the design in the epic's repository", async () => {
      const tracker = makeTracker();
      const { gql, get, update } = clients(tracker);
      gql
        .mockResolvedValueOnce({
          repository: { id: "R_dash", discussionCategory: { id: "DC_dash" } },
        } as never)
        .mockResolvedValueOnce(created(5));
      get.mockResolvedValueOnce({ data: { body: "Epic body" } } as never);
      update.mockResolvedValueOnce({} as never);

      const tdd = await tracker.createTechnicalDesign({
        title: "T",
        body: "B",
        epicId: "other-org/dash#9",
      });

      expect(gql.mock.calls[0]?.[1]).toEqual({ owner: "other-org", repo: "dash", slug: "tdds" });
      expect(gql.mock.calls[1]?.[1]).toMatchObject({
        repositoryId: "R_dash",
        categoryId: "DC_dash",
      });
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ owner: "other-org", repo: "dash", issue_number: 9 }),
      );
      expect(tdd.id).toBe("other-org/dash#5");
    });

    it("reads back a design created for a foreign epic from the same repository", async () => {
      const tracker = makeTracker();
      const { gql, get, listComments, request, update } = clients(tracker);
      gql
        .mockResolvedValueOnce({
          repository: { id: "R_dash", discussionCategory: { id: "DC_dash" } },
        } as never)
        .mockResolvedValueOnce(created(5));
      get.mockResolvedValue({ data: issue(9, { body: "Epic body" }) } as never);
      update.mockResolvedValueOnce({} as never);
      const tdd = await tracker.createTechnicalDesign({
        title: "T",
        body: "B",
        epicId: "other-org/dash#9",
      });
      listComments.mockResolvedValue({ data: [] } as never);
      request.mockResolvedValue({ data: [] } as never);
      get.mockResolvedValue({
        data: issue(9, {
          body: "Epic\n\n<details>\n<summary>LLM Context</summary>\n<!-- flight-rules:metadata -->\n\n```yaml\ntddId: 5\n```\n\n</details>",
        }),
      } as never);
      gql.mockResolvedValueOnce({
        repository: {
          discussion: {
            number: 5,
            body: "B",
            updatedAt: "2026-01-01T00:00:00Z",
            comments: { nodes: [] },
          },
        },
      } as never);

      const epic = await tracker.getEpic("other-org/dash#9");

      expect(gql.mock.calls[2]?.[1]).toEqual({ owner: "other-org", repo: "dash", number: 5 });
      expect(epic.tdd?.id).toBe(tdd.id);
    });

    it("createTechnicalDesign for a local epic still creates in the configured repository with a bare id", async () => {
      const tracker = makeTracker();
      const { gql, get, update } = clients(tracker);
      gql
        .mockResolvedValueOnce({
          repository: { id: "R_abc", discussionCategory: { id: "DC_abc" } },
        } as never)
        .mockResolvedValueOnce(created(5));
      get.mockResolvedValueOnce({ data: { body: "Epic body" } } as never);
      update.mockResolvedValueOnce({} as never);

      const tdd = await tracker.createTechnicalDesign({ title: "T", body: "B", epicId: "10" });

      expect(gql.mock.calls[0]?.[1]).toEqual({ owner: "acme", repo: "proj", slug: "tdds" });
      expect(tdd.id).toBe("5");
    });
  });

  it("rejects an id that is not an issue reference", async () => {
    await expect(makeTracker().getTicket("PROJ-12")).rejects.toMatchObject({
      name: "InvalidIssueRefError",
    });
  });
});

describe("GitHubTracker.linkTicketToEpic", () => {
  beforeEach(() => vi.clearAllMocks());

  it("adds the ticket as a native sub-issue of the epic", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);

    mockRequest.mockImplementation((route: string) => {
      if (route.startsWith("GET")) return Promise.resolve({ data: [] } as never);
      return Promise.resolve({ data: {} } as never);
    });
    // resolveIssueId(7) → global id 999
    mockGet.mockResolvedValueOnce({ data: { id: 999, number: 7 } } as never);

    await tracker.linkTicketToEpic("7", "10");

    expect(mockRequest).toHaveBeenCalledWith(
      "POST /repos/{owner}/{repo}/issues/{issue_number}/sub_issues",
      { owner: "acme", repo: "proj", issue_number: 10, sub_issue_id: 999 },
    );
  });

  it("does not re-add a ticket already a sub-issue", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);

    mockRequest.mockResolvedValueOnce({
      data: [{ number: 7, repository_url: "https://api.github.com/repos/acme/proj" }],
    } as never);

    await tracker.linkTicketToEpic("7", "10");

    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(mockRequest).toHaveBeenCalledWith(
      "GET /repos/{owner}/{repo}/issues/{issue_number}/sub_issues",
      { owner: "acme", repo: "proj", issue_number: 10, per_page: 100, page: 1 },
    );
  });
});

describe("GitHubTracker.getTicketEpicId", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns the parent issue number from the sub-issue parent endpoint", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);
    mockRequest.mockResolvedValueOnce({
      data: { number: 166, title: "E1", repository_url: "https://api.github.com/repos/acme/proj" },
    } as never);

    await expect(tracker.getTicketEpicId("177")).resolves.toBe("166");
    expect(mockRequest).toHaveBeenCalledWith(
      "GET /repos/{owner}/{repo}/issues/{issue_number}/parent",
      {
        owner: "acme",
        repo: "proj",
        issue_number: 177,
      },
    );
  });

  it("returns null when the issue has no parent", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);
    mockRequest.mockRejectedValueOnce(
      Object.assign(new Error("No parent issue found"), { status: 404 }),
    );

    await expect(tracker.getTicketEpicId("216")).resolves.toBeNull();
  });

  it("rethrows any other failure", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);
    mockRequest.mockRejectedValueOnce(Object.assign(new Error("Bad credentials"), { status: 401 }));

    await expect(tracker.getTicketEpicId("216")).rejects.toThrow("Bad credentials");
  });
});

describe("GitHubTracker.blockTicket", () => {
  beforeEach(() => vi.clearAllMocks());

  it("adds a native blocked_by dependency using the blocker global id", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);

    mockRequest.mockImplementation(((route: string) => {
      if (route.startsWith("GET")) return Promise.resolve({ data: [] });
      return Promise.resolve({ data: {} });
    }) as never);
    // resolveIssueId(3) → global id 555
    mockGet.mockResolvedValueOnce({ data: { id: 555, number: 3 } } as never);

    await tracker.blockTicket("7", "3");

    expect(mockRequest).toHaveBeenCalledWith(
      "POST /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by",
      { owner: "acme", repo: "proj", issue_number: 7, issue_id: 555 },
    );
  });

  it("does not re-add an existing blocker", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);
    mockRequest.mockResolvedValueOnce({
      data: [{ number: 3, repository_url: "https://api.github.com/repos/acme/proj" }],
    } as never);

    await tracker.blockTicket("7", "3");

    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it("rejects a self-block", async () => {
    const tracker = makeTracker();
    await expect(tracker.blockTicket("7", "7")).rejects.toThrow("cannot block itself");
  });
});

describe("GitHubTracker.unblockTicket", () => {
  beforeEach(() => vi.clearAllMocks());

  it("deletes the blocked_by dependency using the blocker global id", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);

    mockGet.mockResolvedValueOnce({ data: { id: 555, number: 3 } } as never);
    mockRequest.mockResolvedValue({ data: {} } as never);

    await tracker.unblockTicket("7", "3");

    expect(mockRequest).toHaveBeenCalledWith(
      "DELETE /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by/{issue_id}",
      { owner: "acme", repo: "proj", issue_number: 7, issue_id: 555 },
    );
  });
});

describe("GitHubTracker.getEpic metadata", () => {
  beforeEach(() => vi.clearAllMocks());

  it("populates metadata from the body sentinel block", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockListComments = vi.mocked(tracker.octokit.rest.issues.listComments);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);
    // @ts-expect-error — accessing private field for test setup
    const mockGql = vi.mocked(tracker.gql);

    const body =
      "Epic body\n\n<details>\n<summary>LLM Context</summary>\n<!-- flight-rules:metadata -->\n\n```yaml\ntddId: 3\n```\n\n</details>";
    mockGet.mockResolvedValueOnce({
      data: {
        number: 42,
        state: "open",
        labels: [],
        title: "My Epic",
        body,
        updated_at: "2026-01-01T00:00:00Z",
        assignee: null,
      },
    } as never);
    mockListComments.mockResolvedValueOnce({ data: [] } as never);
    mockRequest.mockResolvedValue({ data: [] } as never);
    // getEpic sees tddId: 3 and calls getTechnicalDesign('3') — stub the gql response
    mockGql.mockResolvedValueOnce({
      repository: {
        discussion: {
          number: 3,
          body: "TDD body",
          updatedAt: "2026-01-01T00:00:00Z",
          comments: { nodes: [] },
        },
      },
    } as never);

    const epic = await tracker.getEpic("42");
    expect(epic.metadata.tddId).toBe(3);
  });
});

describe("GitHubTracker.getEpic design lookup", () => {
  beforeEach(() => vi.clearAllMocks());

  const epicBody =
    "Epic body\n\n<details>\n<summary>LLM Context</summary>\n<!-- flight-rules:metadata -->\n\n```yaml\ntddId: 5\n```\n\n</details>";

  const queriedRepositories = async (
    epicId: string,
  ): Promise<Array<{ owner: string; repo: string; number: number }>> => {
    const tracker = makeTracker();
    const {
      get: mockGet,
      listComments: mockListComments,
      request: mockRequest,
      gql: mockGql,
    } = clients(tracker);
    mockGet.mockResolvedValueOnce({
      data: {
        number: 10,
        state: "open",
        labels: [],
        title: "Epic",
        body: epicBody,
        updated_at: "2026-01-01T00:00:00Z",
        assignee: null,
      },
    } as never);
    mockListComments.mockResolvedValueOnce({ data: [] } as never);
    mockRequest.mockResolvedValue({ data: [] } as never);
    mockGql.mockResolvedValueOnce({
      repository: {
        discussion: {
          number: 5,
          body: "TDD body",
          updatedAt: "2026-01-01T00:00:00Z",
          comments: { nodes: [] },
        },
      },
    } as never);

    await tracker.getEpic(epicId);

    return mockGql.mock.calls.map(
      (call) => call[1] as { owner: string; repo: string; number: number },
    );
  };

  it("reads a foreign epic's design from the epic's own repository", async () => {
    const calls = await queriedRepositories("other-org/dash#10");
    expect(calls).toEqual([{ owner: "other-org", repo: "dash", number: 5 }]);
  });

  it("reads a local epic's design from the configured repository", async () => {
    const calls = await queriedRepositories("10");
    expect(calls).toEqual([{ owner: "acme", repo: "proj", number: 5 }]);
  });
});

describe("GitHubTracker.getTicket metadata", () => {
  beforeEach(() => vi.clearAllMocks());

  it("populates metadata from the body sentinel block", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockListComments = vi.mocked(tracker.octokit.rest.issues.listComments);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);

    const body =
      "Ticket body\n\n<details>\n<summary>LLM Context</summary>\n<!-- flight-rules:metadata -->\n\n```yaml\nepicId: 10\n```\n\n</details>";
    mockGet.mockResolvedValueOnce({
      data: {
        number: 7,
        state: "open",
        labels: [],
        title: "Fix login",
        body,
        updated_at: "2026-01-01T00:00:00Z",
        assignee: null,
        user: { login: "bob" },
      },
    } as never);
    mockListComments.mockResolvedValueOnce({ data: [] } as never);
    mockRequest.mockResolvedValue({ data: [] } as never);

    const ticket = await tracker.getTicket("7");
    expect(ticket.metadata.epicId).toBe(10);
    expect(ticket.reporter).toBe("bob");
    expect(ticket.issueType).toBe("Issue");
  });
});

describe("GitHubTracker.updateEpicMetadata", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fetches the epic body, splices the patch, and updates the issue", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockUpdate = vi.mocked(tracker.octokit.rest.issues.update);

    mockGet.mockResolvedValueOnce({ data: { body: "Epic body" } } as never);
    mockUpdate.mockResolvedValueOnce({} as never);

    await tracker.updateEpicMetadata("42", { tddId: 7 });

    expect(mockGet).toHaveBeenCalledWith({ owner: "acme", repo: "proj", issue_number: 42 });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        issue_number: 42,
        body: expect.stringContaining("tddId: 7") as string,
      }),
    );
  });
});

describe("GitHubTracker.updateTicketMetadata", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fetches the ticket body, splices the patch, and updates the issue", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockUpdate = vi.mocked(tracker.octokit.rest.issues.update);

    mockGet.mockResolvedValueOnce({ data: { body: "Ticket body" } } as never);
    mockUpdate.mockResolvedValueOnce({} as never);

    await tracker.updateTicketMetadata("7", { notes: "Use JWT rotation" });

    expect(mockGet).toHaveBeenCalledWith({ owner: "acme", repo: "proj", issue_number: 7 });
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        issue_number: 7,
        body: expect.stringContaining("Use JWT rotation") as string,
      }),
    );
  });
});

describe("GitHubTracker.updateEpicDescription", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rewrites the body preserving metadata, keeps the epic + status labels, and replaces free-form labels", async () => {
    const tracker = makeTracker();
    const existingBody = new BodyMetadataService().splice("old epic body", { notes: "keep me" });
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockUpdate = vi.mocked(tracker.octokit.rest.issues.update);
    // @ts-expect-error — accessing private field for test setup
    const mockListComments = vi.mocked(tracker.octokit.rest.issues.listComments);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);

    mockGet.mockResolvedValue({
      data: {
        number: 42,
        state: "open",
        labels: [{ name: "epic" }, { name: "status:in-progress" }, { name: "stale" }],
        title: "My Epic",
        body: existingBody,
        updated_at: "2026-01-01T00:00:00Z",
        assignee: null,
      },
    } as never);
    mockUpdate.mockResolvedValue({} as never);
    mockListComments.mockResolvedValue({ data: [] } as never);
    mockRequest.mockResolvedValue({ data: [] } as never);

    await tracker.updateEpicDescription("42", { body: "brand new epic body", labels: ["bug"] });

    const call = mockUpdate.mock.calls[0]?.[0] as {
      body: string;
      labels: string[];
      issue_number: number;
    };
    expect(call.issue_number).toBe(42);
    expect(call.body).toContain("brand new epic body");
    expect(call.body).toContain("notes: keep me");
    expect(call.labels).toEqual(["epic", "status:in-progress", "bug"]);
  });

  it("leaves labels untouched when --labels is not supplied", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockUpdate = vi.mocked(tracker.octokit.rest.issues.update);
    // @ts-expect-error — accessing private field for test setup
    const mockListComments = vi.mocked(tracker.octokit.rest.issues.listComments);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);

    mockGet.mockResolvedValue({
      data: {
        number: 42,
        state: "open",
        labels: [{ name: "epic" }],
        title: "My Epic",
        body: "old",
        updated_at: "2026-01-01T00:00:00Z",
        assignee: null,
      },
    } as never);
    mockUpdate.mockResolvedValue({} as never);
    mockListComments.mockResolvedValue({ data: [] } as never);
    mockRequest.mockResolvedValue({ data: [] } as never);

    await tracker.updateEpicDescription("42", { body: "new" });

    const call = mockUpdate.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(call).not.toHaveProperty("labels");
  });
});

describe("GitHubTracker.updateTddMetadata", () => {
  beforeEach(() => vi.clearAllMocks());

  it("fetches the discussion by node id and calls the update mutation", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGql = vi.mocked(tracker.gql);

    mockGql
      .mockResolvedValueOnce({
        repository: { discussion: { id: "D_kwDOABC123", body: "TDD body" } },
      } as never)
      .mockResolvedValueOnce({ updateDiscussion: { discussion: { number: 3 } } } as never);

    await tracker.updateTddMetadata("3", { epicId: 10 });

    expect(mockGql).toHaveBeenCalledTimes(2);
    const mutVars = mockGql.mock.calls[1]?.[1] as
      | { discussionId: string; body: string }
      | undefined;
    expect(mutVars?.discussionId).toBe("D_kwDOABC123");
    expect(mutVars?.body).toContain("epicId: 10");
  });
});

describe("GitHubTracker.createTechnicalDesign metadata", () => {
  beforeEach(() => vi.clearAllMocks());

  it("writes epicId into TDD body and tddId back to epic body", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGql = vi.mocked(tracker.gql);
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockUpdate = vi.mocked(tracker.octokit.rest.issues.update);

    mockGql
      .mockResolvedValueOnce({
        repository: { id: "R_abc", discussionCategory: { id: "DC_abc" } },
      } as never)
      .mockResolvedValueOnce({
        createDiscussion: {
          discussion: {
            number: 5,
            body: "TDD body",
            updatedAt: "2026-01-01T00:00:00Z",
            url: "https://github.com/acme/proj/discussions/5",
          },
        },
      } as never);

    mockGet.mockResolvedValueOnce({ data: { body: "Epic body" } } as never);
    mockUpdate.mockResolvedValueOnce({} as never);

    const tdd = await tracker.createTechnicalDesign({
      title: "Auth TDD",
      body: "TDD body",
      epicId: "10",
    });

    // Tickets link the design by this URL, so it must come back from create.
    expect(tdd.url).toBe("https://github.com/acme/proj/discussions/5");

    // The mutation body should contain epicId: 10 in the metadata block
    const createArgs = mockGql.mock.calls[1] as [string, Record<string, unknown>] | undefined;
    expect(createArgs?.[1]?.["body"]).toContain("epicId: 10");

    // The issues.update call should write tddId: 5 to the epic body
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.stringContaining("tddId: 5") as string,
      }),
    );
  });
});

describe("GitHubTracker.updateTechnicalDesign", () => {
  beforeEach(() => vi.clearAllMocks());

  const existingBody =
    "Old body\n\n<details>\n<summary>LLM Context</summary>\n<!-- flight-rules:metadata -->\n\n```yaml\nepicId: 10\n```\n\n</details>";

  const stubDiscussion = () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGql = vi.mocked(tracker.gql);
    mockGql
      .mockResolvedValueOnce({
        repository: { discussion: { id: "D_1", title: "Old title", body: existingBody } },
      } as never)
      .mockResolvedValueOnce({} as never)
      .mockResolvedValueOnce({
        repository: {
          discussion: {
            number: 5,
            body: existingBody,
            updatedAt: "2026-01-01T00:00:00Z",
            comments: { nodes: [] },
          },
        },
      } as never);
    return { tracker, mockGql };
  };

  it("updates the discussion and splices the existing metadata into the new body", async () => {
    const { tracker, mockGql } = stubDiscussion();

    await tracker.updateTechnicalDesign("5", { title: "New title", body: "New body" });

    const vars = mockGql.mock.calls[1]?.[1] as Record<string, string>;
    expect(mockGql.mock.calls[1]?.[0]).toContain("updateDiscussion");
    expect(vars["discussionId"]).toBe("D_1");
    expect(vars["title"]).toBe("New title");
    expect(vars["body"]).toContain("New body");
    expect(vars["body"]).not.toContain("Old body");
    expect(vars["body"]).toContain("flight-rules:metadata");
    expect(vars["body"]).toContain("epicId: 10");
  });

  it("sends no title on a body-only edit", async () => {
    const { tracker, mockGql } = stubDiscussion();

    await tracker.updateTechnicalDesign("5", { body: "New body" });

    const vars = mockGql.mock.calls[1]?.[1] as Record<string, string>;
    expect(vars).not.toHaveProperty("title");
    expect(vars["body"]).toContain("New body");
  });

  it("sends no body on a title-only edit", async () => {
    const { tracker, mockGql } = stubDiscussion();

    await tracker.updateTechnicalDesign("5", { title: "New title" });

    const vars = mockGql.mock.calls[1]?.[1] as Record<string, string>;
    expect(vars).not.toHaveProperty("body");
    expect(vars["title"]).toBe("New title");
  });

  it("reports a partial write when the readback fails after the mutation", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGql = vi.mocked(tracker.gql);
    mockGql
      .mockResolvedValueOnce({
        repository: { discussion: { id: "D_1", body: existingBody } },
      } as never)
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(new Error("readback failed"));

    await expect(tracker.updateTechnicalDesign("5", { title: "T" })).rejects.toMatchObject({
      name: "TaskTrackerPartialWriteError",
      id: "5",
    });
  });
});

describe("GitHubTracker.getTechnicalDesign metadata", () => {
  beforeEach(() => vi.clearAllMocks());

  it("populates metadata from the body sentinel block", async () => {
    const tracker = makeTracker();
    const { gql: mockGql } = clients(tracker);

    const body =
      "TDD body\n\n<details>\n<summary>LLM Context</summary>\n<!-- flight-rules:metadata -->\n\n```yaml\nepicId: 10\n```\n\n</details>";
    mockGql.mockResolvedValueOnce({
      repository: {
        discussion: {
          number: 5,
          body,
          updatedAt: "2026-01-01T00:00:00Z",
          comments: { nodes: [] },
        },
      },
    } as never);

    const tdd = await tracker.getTechnicalDesign("5");
    expect(tdd.metadata.epicId).toBe(10);
    expect(tdd.epicId).toBe("10");
  });
});

describe("GitHubTracker technical design ids", () => {
  beforeEach(() => vi.clearAllMocks());

  const discussionReply = (body: string) => ({
    repository: {
      discussion: {
        number: 5,
        body,
        updatedAt: "2026-01-01T00:00:00Z",
        comments: { nodes: [] },
      },
    },
  });

  it.each(["5", "#5", "acme/proj#5"])(
    "reads discussion %s from the configured repository",
    async (id) => {
      const tracker = makeTracker();
      const { gql: mockGql } = clients(tracker);
      mockGql.mockResolvedValueOnce(discussionReply("Body") as never);

      await tracker.getTechnicalDesign(id);

      expect(mockGql.mock.calls[0]?.[1]).toEqual({ owner: "acme", repo: "proj", number: 5 });
    },
  );

  it("keeps the qualification of a foreign epic on the design it reads back", async () => {
    const tracker = makeTracker();
    const { gql: mockGql } = clients(tracker);
    const body =
      "TDD\n\n<details>\n<summary>LLM Context</summary>\n<!-- flight-rules:metadata -->\n\n```yaml\nepicId: Good-Ground-Collective/dash#9\n```\n\n</details>";
    mockGql.mockResolvedValueOnce(discussionReply(body) as never);

    const tdd = await tracker.getTechnicalDesign("5");

    expect(tdd.epicId).toBe("Good-Ground-Collective/dash#9");
  });

  it("resolves a numeric epicId against the design's own repository", async () => {
    const tracker = makeTracker();
    const { gql: mockGql } = clients(tracker);
    const body =
      "TDD\n\n<details>\n<summary>LLM Context</summary>\n<!-- flight-rules:metadata -->\n\n```yaml\nepicId: 9\n```\n\n</details>";
    mockGql.mockResolvedValueOnce(discussionReply(body) as never);

    const tdd = await tracker.getTechnicalDesign("other-org/dash#5");

    expect(tdd.epicId).toBe("other-org/dash#9");
    expect(tdd.id).toBe("other-org/dash#5");
  });

  it.each([
    ["#10", "epicId: 10"],
    ["acme/proj#10", "epicId: 10"],
    ["Good-Ground-Collective/dash#9", "epicId: 9"],
  ])("writes epic %s into the design metadata as %s", async (epicId, expected) => {
    const tracker = makeTracker();
    const { gql: mockGql, get: mockGet, update: mockUpdate } = clients(tracker);
    mockGql
      .mockResolvedValueOnce({
        repository: { id: "R_abc", discussionCategory: { id: "DC_abc" } },
      } as never)
      .mockResolvedValueOnce({
        createDiscussion: {
          discussion: { number: 5, body: "B", updatedAt: "2026-01-01T00:00:00Z" },
        },
      } as never);
    mockGet.mockResolvedValueOnce({ data: { body: "Epic body" } } as never);
    mockUpdate.mockResolvedValueOnce({} as never);

    await tracker.createTechnicalDesign({ title: "T", body: "B", epicId });

    const createArgs = mockGql.mock.calls[1] as [string, Record<string, unknown>] | undefined;
    expect(createArgs?.[1]?.["body"]).toContain(expected);
  });
});

describe("GitHubTracker.getTechnicalDesign comments", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns discussion comments in the Comment shape, markdown preserved", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGql = vi.mocked(tracker.gql);
    const markdown = "Try:\n\n```ts\nconst x = 1\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |";
    mockGql.mockResolvedValueOnce({
      repository: {
        discussion: {
          number: 5,
          body: "TDD body",
          updatedAt: "2026-01-01T00:00:00Z",
          comments: {
            nodes: [
              {
                id: "DC_1",
                body: markdown,
                author: { login: "alice" },
                createdAt: "2026-01-02T00:00:00Z",
                updatedAt: "2026-01-03T00:00:00Z",
              },
            ],
          },
        },
      },
    } as never);

    const tdd = await tracker.getTechnicalDesign("5");
    expect(tdd.comments).toEqual([
      {
        id: "DC_1",
        body: markdown,
        author: "alice",
        createdAt: "2026-01-02T00:00:00Z",
        updatedAt: "2026-01-03T00:00:00Z",
      },
    ]);
  });
});

describe("GitHubTracker.addTechnicalDesignComment", () => {
  beforeEach(() => vi.clearAllMocks());

  it("resolves the discussion node id and runs addDiscussionComment", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGql = vi.mocked(tracker.gql);
    const body = "Use a table:\n\n| a | b |\n| - | - |\n\n```ts\nconst x = 1\n```";
    mockGql
      .mockResolvedValueOnce({ repository: { discussion: { id: "D_kwDO1" } } } as never)
      .mockResolvedValueOnce({
        addDiscussionComment: {
          comment: {
            id: "DC_9",
            body,
            author: { login: "bot" },
            createdAt: "2026-02-01T00:00:00Z",
            updatedAt: "2026-02-01T00:00:00Z",
          },
        },
      } as never);

    const comment = await tracker.addTechnicalDesignComment("5", body);

    expect(String(mockGql.mock.calls[1]?.[0])).toContain("addDiscussionComment");
    expect(mockGql.mock.calls[1]?.[1]).toEqual({ discussionId: "D_kwDO1", body });
    expect(comment).toEqual({
      id: "DC_9",
      body,
      author: "bot",
      createdAt: "2026-02-01T00:00:00Z",
      updatedAt: "2026-02-01T00:00:00Z",
    });
  });

  it("fails when the discussion does not exist", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGql = vi.mocked(tracker.gql);
    mockGql.mockResolvedValueOnce({ repository: { discussion: null } } as never);
    await expect(tracker.addTechnicalDesignComment("5", "hi")).rejects.toThrow(
      "Discussion #5 not found",
    );
    expect(mockGql).toHaveBeenCalledTimes(1);
  });
});

describe("GitHubTracker.getUsers", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns accountId/displayName pairs for all org members", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockListMembers = vi.mocked(tracker.octokit.rest.orgs.listMembers);
    mockListMembers.mockResolvedValueOnce({
      data: [{ login: "alice" }, { login: "bob" }],
    } as never);
    const result = await tracker.getUsers();
    expect(result).toEqual([
      { accountId: "alice", displayName: "alice" },
      { accountId: "bob", displayName: "bob" },
    ]);
    expect(mockListMembers).toHaveBeenCalledWith({ org: "acme", per_page: 100 });
  });

  it("returns empty array when org has no members", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockListMembers = vi.mocked(tracker.octokit.rest.orgs.listMembers);
    mockListMembers.mockResolvedValueOnce({ data: [] } as never);
    const result = await tracker.getUsers();
    expect(result).toEqual([]);
  });
});

describe("GitHubTracker initiatives (GitHub Projects)", () => {
  beforeEach(() => vi.clearAllMocks());

  const issueItem = (number: number, title: string, labels: string[], repo = "proj") => ({
    content: {
      number,
      title,
      repository: { name: repo, owner: { login: "acme" } },
      labels: { nodes: labels.map((name) => ({ name })) },
    },
  });

  const itemIds = (
    ids: string[],
    pageInfo: { hasNextPage: boolean; endCursor: string | null } = {
      hasNextPage: false,
      endCursor: null,
    },
  ) => ({ node: { items: { pageInfo, nodes: ids.map((id) => ({ content: { id } })) } } });

  const projectPage = (
    nodes: unknown[],
    pageInfo: { hasNextPage: boolean; endCursor: string | null } = {
      hasNextPage: false,
      endCursor: null,
    },
  ) => ({
    repositoryOwner: {
      projectV2: { title: "Q3 Platform", readme: "The big push", items: { pageInfo, nodes } },
    },
  });

  const block = (yaml: string) =>
    `<details>\n<summary>LLM Context</summary>\n<!-- flight-rules:metadata -->\n\n\`\`\`yaml\n${yaml}\n\`\`\`\n\n</details>`;

  /** A tracker over one Project whose README survives between calls. */
  const storedProject = (readme = "") => {
    const tracker = makeTracker();
    const project = { readme };
    const gql = gqlOf(tracker);
    gql.mockImplementation((async (query: string, variables: { input?: { readme: string } }) => {
      if (query.includes("InitiativeOwner")) return { repository: { id: "R_1", owner: { id: "O_1" } } };
      if (query.includes("mutation CreateInitiative")) {
        return { createProjectV2: { projectV2: { id: "PVT_7", number: 7, title: "Q3 Platform" } } };
      }
      if (query.includes("mutation UpdateInitiative")) {
        project.readme = variables.input?.readme ?? project.readme;
        return {};
      }
      return {
        repositoryOwner: {
          projectV2: {
            id: "PVT_7",
            title: "Q3 Platform",
            readme: project.readme,
            items: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
          },
        },
      };
    }) as never);
    return { tracker, project, gql };
  };

  it("stores created metadata in the README's LLM Context block and reads it back", async () => {
    const { tracker, project } = storedProject();

    const created = await tracker.createInitiative({
      title: "Q3 Platform",
      body: "The big push",
      metadata: { sandbox: "host" },
    });

    expect(project.readme).toBe(`The big push\n\n${block("sandbox: host")}`);
    expect(created).toMatchObject({ body: project.readme, metadata: { sandbox: "host" } });
    await expect(tracker.getInitiative("7")).resolves.toMatchObject({
      body: project.readme,
      metadata: { sandbox: "host" },
    });
  });

  it("reads a README with no block as empty metadata and leaves it unblocked on a body edit", async () => {
    const { tracker, project } = storedProject("The big push");

    await expect(tracker.getInitiative("7")).resolves.toMatchObject({ metadata: {} });
    await tracker.updateInitiativeDescription("7", { body: "A bigger push" });

    expect(project.readme).toBe("A bigger push");
  });

  it("keeps the stored metadata when an edited body has no block", async () => {
    const { tracker, project } = storedProject(`The big push\n\n${block("sandbox: host")}`);

    const edited = await tracker.updateInitiativeDescription("7", { body: "A bigger push" });

    expect(project.readme).toBe(`A bigger push\n\n${block("sandbox: host")}`);
    expect(edited.metadata).toEqual({ sandbox: "host" });
  });

  it("changes only the block for a metadata update", async () => {
    const { tracker, project, gql } = storedProject(`The big push\n\n${block("sandbox: host")}`);

    await tracker.updateInitiativeMetadata("7", { sandbox: "container" });

    expect(project.readme).toBe(`The big push\n\n${block("sandbox: container")}`);
    expect(gql.mock.calls.at(-1)?.[1]).toEqual({ input: { projectId: "PVT_7", readme: project.readme } });
  });

  it("refuses a README over the limit before creating the project", async () => {
    const { tracker, gql } = storedProject();

    await expect(
      tracker.createInitiative({ title: "Q3 Platform", body: "x".repeat(65_536), metadata: { sandbox: "host" } }),
    ).rejects.toMatchObject({ name: "ProjectReadmeTooLongError" });
    expect(gql).not.toHaveBeenCalled();
  });

  it("accepts a README exactly at the limit", async () => {
    const { tracker, project } = storedProject();

    await tracker.createInitiative({ title: "Q3 Platform", body: "x".repeat(65_536) });

    expect(project.readme).toHaveLength(65_536);
  });

  it.each([
    ["a body edit", (tracker: GitHubTaskTracker) => tracker.updateInitiativeDescription("7", { body: "x".repeat(65_530) })],
    ["a metadata update", (tracker: GitHubTaskTracker) => tracker.updateInitiativeMetadata("7", { notes: "x".repeat(65_536) })],
  ])("refuses %s whose spliced README is over the limit, writing nothing", async (_name, write) => {
    const stored = `The big push\n\n${block("sandbox: host")}`;
    const { tracker, project } = storedProject(stored);

    await expect(write(tracker)).rejects.toMatchObject({ name: "ProjectReadmeTooLongError" });
    expect(project.readme).toBe(stored);
  });

  it("creates a project linked to the repo and writes the body to its README", async () => {
    const tracker = makeTracker();
    const gql = gqlOf(tracker);
    gql
      .mockResolvedValueOnce({ repository: { id: "R_1", owner: { id: "O_1" } } } as never)
      .mockResolvedValueOnce({
        createProjectV2: { projectV2: { id: "PVT_7", number: 7, title: "Q3 Platform" } },
      } as never)
      .mockResolvedValueOnce({} as never);

    const initiative = await tracker.createInitiative({
      title: "Q3 Platform",
      body: "The big push",
    });

    expect(gql.mock.calls[1]?.[1]).toEqual({
      ownerId: "O_1",
      repositoryId: "R_1",
      title: "Q3 Platform",
    });
    expect(gql.mock.calls[2]?.[1]).toEqual({
      input: { projectId: "PVT_7", readme: "The big push" },
    });
    expect(initiative).toEqual({
      id: "7",
      size: "initiative",
      title: "Q3 Platform",
      body: "The big push",
      epics: [],
      metadata: {},
    });
  });

  it("reports a partial write when the README update fails after the project exists", async () => {
    const tracker = makeTracker();
    gqlOf(tracker)
      .mockResolvedValueOnce({ repository: { id: "R_1", owner: { id: "O_1" } } } as never)
      .mockResolvedValueOnce({
        createProjectV2: { projectV2: { id: "PVT_7", number: 7, title: "Q3 Platform" } },
      } as never)
      .mockRejectedValueOnce(new Error("readme denied"));

    await expect(
      tracker.createInitiative({ title: "Q3 Platform", body: "The big push" }),
    ).rejects.toMatchObject({
      name: "TaskTrackerPartialWriteError",
      id: "7",
      message: "readme denied",
    } satisfies Partial<TaskTrackerPartialWriteError>);
  });

  it("warns that a given reporter was not applied to the initiative", async () => {
    const { tracker } = storedProject();

    const created = await tracker.createInitiative({ title: "Q3 Platform", body: "The big push", reporter: "acct-7" });

    expect(created.warnings).toEqual([expect.stringContaining("acct-7 was not applied")]);
  });

  it("keeps the reporter warning when the README update fails", async () => {
    const tracker = makeTracker();
    gqlOf(tracker)
      .mockResolvedValueOnce({ repository: { id: "R_1", owner: { id: "O_1" } } } as never)
      .mockResolvedValueOnce({
        createProjectV2: { projectV2: { id: "PVT_7", number: 7, title: "Q3 Platform" } },
      } as never)
      .mockRejectedValueOnce(new Error("readme denied"));

    await expect(
      tracker.createInitiative({ title: "Q3 Platform", body: "The big push", reporter: "acct-7" }),
    ).rejects.toMatchObject({
      name: "TaskTrackerPartialWriteError",
      id: "7",
      warnings: [expect.stringContaining("acct-7 was not applied")],
    });
  });

  it("returns the project README and its epic-labelled issues from every repo, across pages", async () => {
    const tracker = makeTracker();
    const gql = gqlOf(tracker);
    gql
      .mockResolvedValueOnce(
        projectPage(
          [
            issueItem(19, "Decomposition", ["epic"]),
            issueItem(20, "A ticket", ["ticket"]),
            issueItem(21, "Other repo epic", ["epic"], "elsewhere"),
            { content: {} },
            null,
          ],
          { hasNextPage: true, endCursor: "c1" },
        ) as never,
      )
      .mockResolvedValueOnce(projectPage([issueItem(30, "Rollout", ["epic"])]) as never);

    const initiative = await tracker.getInitiative("7");

    expect(gql.mock.calls[0]?.[1]).toEqual({ owner: "acme", number: 7, after: null });
    expect(gql.mock.calls[1]?.[1]).toEqual({ owner: "acme", number: 7, after: "c1" });
    expect(initiative).toEqual({
      id: "7",
      size: "initiative",
      metadata: {},
      title: "Q3 Platform",
      body: "The big push",
      epics: [
        { id: "19", title: "Decomposition" },
        { id: "acme/elsewhere#21", title: "Other repo epic" },
        { id: "30", title: "Rollout" },
      ],
    });
  });

  it("lists an epic from another repository under a qualified id", async () => {
    const tracker = makeTracker();
    gqlOf(tracker).mockResolvedValueOnce(
      projectPage([
        {
          content: {
            number: 442,
            title: "Orchestrate",
            repository: { name: "Flight-Rules", owner: { login: "other-org" } },
            labels: { nodes: [{ name: "epic" }] },
          },
        },
      ]) as never,
    );

    const initiative = await tracker.getInitiative("12");

    expect(initiative.epics).toEqual([{ id: "other-org/Flight-Rules#442", title: "Orchestrate" }]);
  });

  it("includes archived items and matches the epic label in any case", async () => {
    const tracker = makeTracker();
    const gql = gqlOf(tracker);
    gql.mockResolvedValueOnce(projectPage([issueItem(19, "Decomposition", ["Epic"])]) as never);

    const initiative = await tracker.getInitiative("7");

    expect(gql.mock.calls[0]?.[0]).toContain("archivedStates: [ARCHIVED, NOT_ARCHIVED]");
    expect(initiative.epics).toEqual([{ id: "19", title: "Decomposition" }]);
  });

  it("throws when the owner has no project with that number", async () => {
    const tracker = makeTracker();
    gqlOf(tracker).mockResolvedValueOnce({ repositoryOwner: { projectV2: null } } as never);

    await expect(tracker.getInitiative("7")).rejects.toThrow(
      "initiative 7 not found: no GitHub Project #7 owned by acme",
    );
  });

  it("maps GitHub's NOT_FOUND error on projectV2 to the same message", async () => {
    const tracker = makeTracker();
    gqlOf(tracker).mockRejectedValueOnce(
      Object.assign(new Error("Could not resolve to a ProjectV2 with the number 7."), {
        errors: [{ type: "NOT_FOUND", path: ["repositoryOwner", "projectV2"] }],
      }),
    );

    await expect(tracker.linkEpicToInitiative("19", "7")).rejects.toThrow(
      "initiative 7 not found: no GitHub Project #7 owned by acme",
    );
  });

  it("rejects an initiative id that is not a project number", async () => {
    const tracker = makeTracker();
    await expect(tracker.getInitiative("PVT_7")).rejects.toThrow(
      'initiative id must be a GitHub Project number, got "PVT_7"',
    );
    expect(gqlOf(tracker)).not.toHaveBeenCalled();
  });

  it("adds the epic issue to the project", async () => {
    const tracker = makeTracker();
    const gql = gqlOf(tracker);
    gql
      .mockResolvedValueOnce({
        repositoryOwner: { projectV2: { id: "PVT_7" } },
        repository: { issue: { id: "I_19" } },
      } as never)
      .mockResolvedValueOnce({} as never)
      .mockResolvedValueOnce(itemIds(["I_19"]) as never);

    await tracker.linkEpicToInitiative("19", "7");

    expect(gql.mock.calls[0]?.[1]).toEqual({
      projectOwner: "acme",
      owner: "acme",
      repo: "proj",
      number: 7,
      issue: 19,
    });
    expect(gql.mock.calls[1]?.[0]).toContain("addProjectV2ItemById");
    expect(gql.mock.calls[1]?.[1]).toEqual({ projectId: "PVT_7", contentId: "I_19" });
    expect(gql.mock.calls[2]?.[1]).toEqual({ projectId: "PVT_7", after: null });
  });

  it("looks the project up under the configured owner and the epic under its own repository", async () => {
    const tracker = makeTracker();
    const gql = gqlOf(tracker);
    gql
      .mockResolvedValueOnce({
        repositoryOwner: { projectV2: { id: "PVT_7" } },
        repository: { issue: { id: "I_5" } },
      } as never)
      .mockResolvedValueOnce({} as never)
      .mockResolvedValueOnce(itemIds(["I_5"]) as never);

    await tracker.linkEpicToInitiative("other-org/dash#5", "7");

    expect(gql.mock.calls[0]?.[1]).toEqual({
      projectOwner: "acme",
      owner: "other-org",
      repo: "dash",
      number: 7,
      issue: 5,
    });
  });

  describe("waiting for the linked epic to be listed", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const linkTargets = {
      repositoryOwner: { projectV2: { id: "PVT_7" } },
      repository: { issue: { id: "I_19" } },
    };

    it("polls until the project lists the epic", async () => {
      const tracker = makeTracker();
      const gql = gqlOf(tracker);
      gql
        .mockResolvedValueOnce(linkTargets as never)
        .mockResolvedValueOnce({} as never)
        .mockResolvedValueOnce(itemIds([]) as never)
        .mockResolvedValueOnce(itemIds(["I_other"]) as never)
        .mockResolvedValueOnce(itemIds(["I_19"]) as never);

      const link = tracker.linkEpicToInitiative("19", "7");
      await vi.advanceTimersByTimeAsync(2_000);
      await link;

      expect(gql).toHaveBeenCalledTimes(5);
    });

    it("follows item pagination when looking for the epic", async () => {
      const tracker = makeTracker();
      const gql = gqlOf(tracker);
      gql
        .mockResolvedValueOnce(linkTargets as never)
        .mockResolvedValueOnce({} as never)
        .mockResolvedValueOnce(
          itemIds(["I_other"], { hasNextPage: true, endCursor: "c1" }) as never,
        )
        .mockResolvedValueOnce(itemIds(["I_19"]) as never);

      await tracker.linkEpicToInitiative("19", "7");

      expect(gql.mock.calls[3]?.[1]).toEqual({ projectId: "PVT_7", after: "c1" });
    });

    it("stops waiting after about ten seconds without failing the link", async () => {
      const tracker = makeTracker();
      const gql = gqlOf(tracker);
      gql
        .mockResolvedValueOnce(linkTargets as never)
        .mockResolvedValueOnce({} as never)
        .mockResolvedValue(itemIds([]) as never);

      const link = tracker.linkEpicToInitiative("19", "7");
      await vi.advanceTimersByTimeAsync(10_000);
      await expect(link).resolves.toBeUndefined();

      const polls = gql.mock.calls.filter(([query]) => String(query).includes("InitiativeItemIds"));
      expect(polls.length).toBe(11);
    });
  });

  it("throws before mutating when the epic issue does not exist", async () => {
    const tracker = makeTracker();
    const gql = gqlOf(tracker);
    gql.mockResolvedValueOnce({
      repositoryOwner: { projectV2: { id: "PVT_7" } },
      repository: { issue: null },
    } as never);

    await expect(tracker.linkEpicToInitiative("19", "7")).rejects.toThrow(
      "epic 19 not found in acme/proj",
    );
    expect(gql).toHaveBeenCalledTimes(1);
  });

  it("updates the project README and title, then returns the initiative", async () => {
    const tracker = makeTracker();
    const gql = gqlOf(tracker);
    gql
      .mockResolvedValueOnce({ repositoryOwner: { projectV2: { id: "PVT_7" } } } as never)
      .mockResolvedValueOnce({} as never)
      .mockResolvedValueOnce(projectPage([]) as never);

    const initiative = await tracker.updateInitiativeDescription("7", {
      body: "new idea body",
      title: "New Idea",
    });

    expect(gql.mock.calls[1]?.[1]).toEqual({
      input: { projectId: "PVT_7", readme: "new idea body", title: "New Idea" },
    });
    expect(initiative.id).toBe("7");
    expect(initiative.size).toBe("initiative");
  });

  it("leaves the project title out of the update when no title is given", async () => {
    const tracker = makeTracker();
    const gql = gqlOf(tracker);
    gql
      .mockResolvedValueOnce({ repositoryOwner: { projectV2: { id: "PVT_7" } } } as never)
      .mockResolvedValueOnce({} as never)
      .mockResolvedValueOnce(projectPage([]) as never);

    await tracker.updateInitiativeDescription("7", { body: "new idea body" });

    expect(gql.mock.calls[1]?.[1]).toEqual({
      input: { projectId: "PVT_7", readme: "new idea body" },
    });
  });
});

describe("GitHubTracker.ping", () => {
  beforeEach(() => vi.clearAllMocks());

  it("passes bounded probe cancellation through to Octokit", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.repos.get);
    mockGet.mockResolvedValueOnce({ data: {}, headers: {} } as never);
    const signal = new AbortController().signal;
    await tracker.ping({ signal });
    expect(mockGet).toHaveBeenCalledWith({ owner: "acme", repo: "proj", request: { signal } });
  });

  it("reads the configured repo to verify reachability", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.repos.get);
    mockGet.mockResolvedValueOnce({ data: { full_name: "acme/proj" }, headers: {} } as never);
    await tracker.ping();
    expect(mockGet).toHaveBeenCalledWith({ owner: "acme", repo: "proj" });
  });

  it.each([
    ["lists the scopes in the header", { "x-oauth-scopes": "repo, read:org" }, { tokenScopes: ["repo", "read:org"] }],
    ["lists no scopes for an empty header", { "x-oauth-scopes": "" }, { tokenScopes: [] }],
    ["leaves the scopes out without the header", {}, {}],
  ])("%s", async (_, headers, answer) => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.repos.get);
    mockGet.mockResolvedValueOnce({ data: {}, headers } as never);

    expect(await tracker.ping()).toEqual(answer);
  });

  it("propagates the error when the repo is unreachable", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.repos.get);
    mockGet.mockRejectedValueOnce(new Error("Not Found"));
    await expect(tracker.ping()).rejects.toThrow("Not Found");
  });
});

describe("GitHubTracker.closeEpic", () => {
  beforeEach(() => vi.clearAllMocks());

  it("closes the issue as completed and swaps its status label to closed", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const issues = tracker.octokit.rest.issues;
    vi.mocked(issues.update).mockResolvedValue({} as never);
    vi.mocked(issues.get).mockResolvedValueOnce({
      data: { number: 42, labels: [{ name: "epic" }, { name: "status:in-progress" }] },
    } as never);
    vi.mocked(issues.removeLabel).mockResolvedValue({} as never);
    vi.mocked(issues.addLabels).mockResolvedValue({} as never);

    await tracker.closeEpic("42");

    expect(vi.mocked(issues.update)).toHaveBeenCalledWith(
      expect.objectContaining({ issue_number: 42, state: "closed", state_reason: "completed" }),
    );
    expect(vi.mocked(issues.removeLabel)).toHaveBeenCalledWith(
      expect.objectContaining({ issue_number: 42, name: "status:in-progress" }),
    );
    expect(vi.mocked(issues.addLabels)).toHaveBeenCalledWith(
      expect.objectContaining({ issue_number: 42, labels: ["status:closed"] }),
    );
  });

  it.each([
    ["#5", "acme", "proj"],
    ["5", "acme", "proj"],
    ["other-org/dash#5", "other-org", "dash"],
  ])("closeEpic(%s) closes the issue and swaps its label in %s/%s", async (id, owner, repo) => {
    const tracker = makeTracker();
    const { get, update, addLabels, removeLabel, paginate, listLabelsForRepo } = clients(tracker);
    update.mockResolvedValue({} as never);
    get.mockResolvedValueOnce({ data: { number: 5, labels: [{ name: "status:to-do" }] } } as never);
    removeLabel.mockResolvedValue({} as never);
    addLabels.mockResolvedValue({} as never);

    await tracker.closeEpic(id);

    const target = { owner, repo, issue_number: 5 };
    expect(update).toHaveBeenCalledWith({ ...target, state: "closed", state_reason: "completed" });
    expect(paginate).toHaveBeenCalledWith(
      listLabelsForRepo,
      expect.objectContaining({ owner, repo }),
    );
    expect(get).toHaveBeenCalledWith(target);
    expect(removeLabel).toHaveBeenCalledWith({ ...target, name: "status:to-do" });
    expect(addLabels).toHaveBeenCalledWith({ ...target, labels: ["status:closed"] });
  });
});

describe("GitHubTracker.getTicketFormatSignals ids", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ["5", "acme", "proj"],
    ["#5", "acme", "proj"],
    ["other-org/dash#5", "other-org", "dash"],
  ])("reads %s from %s/%s", async (id, owner, repo) => {
    const tracker = makeTracker();
    const { get } = clients(tracker);
    get.mockResolvedValueOnce({ data: { number: 5, body: "", type: { name: "Bug" } } } as never);

    await tracker.getTicketFormatSignals(id);

    expect(get).toHaveBeenCalledWith({ owner, repo, issue_number: 5 });
  });
});

describe("GitHubTracker.transitionTicket", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reuses a repo label that differs only in case, rather than creating a duplicate", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const octokit = tracker.octokit;
    vi.mocked(octokit.paginate).mockResolvedValue([{ name: "status:Needs-QA" }] as never);
    vi.mocked(octokit.rest.issues.get).mockResolvedValueOnce({
      data: { number: 7, labels: [{ name: "ticket" }] },
    } as never);
    vi.mocked(octokit.rest.issues.addLabels).mockResolvedValue({} as never);

    await tracker.transitionTicket("7", "needs qa");

    expect(vi.mocked(octokit.rest.issues.addLabels)).toHaveBeenCalledWith(
      expect.objectContaining({ labels: ["status:Needs-QA"] }),
    );
  });

  it("does not treat the case-variant label it is about to apply as stale", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const octokit = tracker.octokit;
    vi.mocked(octokit.paginate).mockResolvedValue([{ name: "status:Needs-QA" }] as never);
    vi.mocked(octokit.rest.issues.get).mockResolvedValueOnce({
      data: { number: 7, labels: [{ name: "status:Needs-QA" }] },
    } as never);
    vi.mocked(octokit.rest.issues.addLabels).mockResolvedValue({} as never);

    await tracker.transitionTicket("7", "needs qa");

    expect(vi.mocked(octokit.rest.issues.removeLabel)).not.toHaveBeenCalled();
  });

  it("swaps any existing status label for the new status:<slug> label", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const issues = tracker.octokit.rest.issues;
    vi.mocked(issues.get).mockResolvedValueOnce({
      data: { number: 7, labels: [{ name: "ticket" }, { name: "status:to-do" }] },
    } as never);
    vi.mocked(issues.removeLabel).mockResolvedValue({} as never);
    vi.mocked(issues.addLabels).mockResolvedValue({} as never);

    await tracker.transitionTicket("7", "In Review");

    expect(vi.mocked(issues.removeLabel)).toHaveBeenCalledWith({
      owner: "acme",
      repo: "proj",
      issue_number: 7,
      name: "status:to-do",
    });
    expect(vi.mocked(issues.addLabels)).toHaveBeenCalledWith({
      owner: "acme",
      repo: "proj",
      issue_number: 7,
      labels: ["status:in-review"],
    });
  });

  it("derives Ticket.status from a status:* label over the raw issue state", async () => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const issues = tracker.octokit.rest.issues;
    vi.mocked(issues.get).mockResolvedValueOnce({
      data: {
        number: 7,
        state: "open",
        labels: [{ name: "ticket" }, { name: "status:in-progress" }],
        title: "T",
        body: "",
        assignee: null,
        updated_at: "2026-01-01T00:00:00Z",
      },
    } as never);
    vi.mocked(issues.listComments).mockResolvedValueOnce({ data: [] } as never);
    // @ts-expect-error — accessing private field for test setup
    vi.mocked(tracker.octokit.request).mockResolvedValue({ data: [] } as never);

    const ticket = await tracker.getTicket("7");
    expect(ticket.status).toBe("in-progress");
  });
});

describe("GitHubTracker.listTransitions", () => {
  beforeEach(() => vi.clearAllMocks());

  const stubLabels = (tracker: GitHubTaskTracker, names: string[]): void => {
    // @ts-expect-error — accessing private field for test setup
    vi.mocked(tracker.octokit.paginate).mockResolvedValue(names.map((name) => ({ name })) as never);
  };

  it("returns repo status labels in human form", async () => {
    const tracker = makeTracker();
    stubLabels(tracker, ["status:in-progress", "bug", "status:in-review"]);

    await expect(tracker.listTransitions()).resolves.toEqual(["in progress", "in review"]);
  });

  it("returns an empty list when the repo defines no status labels", async () => {
    const tracker = makeTracker();
    stubLabels(tracker, ["bug"]);

    await expect(tracker.listTransitions()).resolves.toEqual([]);
  });

  it("lowercases so the value round-trips through transitionTicket unchanged", async () => {
    const tracker = makeTracker();
    stubLabels(tracker, ["status:Needs-QA"]);

    await expect(tracker.listTransitions()).resolves.toEqual(["needs qa"]);
  });

  it("paginates rather than capping at one page", async () => {
    const tracker = makeTracker();
    const many = Array.from({ length: 150 }, (_, index) => `status:s${index}`);
    stubLabels(tracker, many);

    await expect(tracker.listTransitions()).resolves.toHaveLength(150);
    // @ts-expect-error — accessing private field for the assertion
    expect(tracker.octokit.paginate).toHaveBeenCalled();
  });
});

describe("GitHubTracker throws for unsupported label writes", () => {
  beforeEach(() => vi.clearAllMocks());

  it("rejects addLabel with UnsupportedTrackerOperationError naming the remedy", async () => {
    const tracker = makeTracker();

    await expect(tracker.addLabel("7", "qa")).rejects.toBeInstanceOf(
      UnsupportedTrackerOperationError,
    );
    await expect(tracker.addLabel("7", "qa")).rejects.toThrow(/--tracker jira/);
  });

  it("rejects removeLabel with UnsupportedTrackerOperationError naming the remedy", async () => {
    const tracker = makeTracker();

    await expect(tracker.removeLabel("7", "qa")).rejects.toBeInstanceOf(
      UnsupportedTrackerOperationError,
    );
    await expect(tracker.removeLabel("7", "qa")).rejects.toThrow(/--tracker jira/);
  });

  it("rejects addAttachment with UnsupportedTrackerOperationError naming the remedy", async () => {
    const tracker = makeTracker();

    await expect(tracker.addAttachment("7", "/tmp/a.png")).rejects.toBeInstanceOf(
      UnsupportedTrackerOperationError,
    );
    await expect(tracker.addAttachment("7", "/tmp/a.png")).rejects.toThrow(/--tracker jira/);
  });
});

describe("GitHubTracker technical design attachments", () => {
  it("fails with an error naming the limitation", async () => {
    const tracker = makeTracker();
    expect(() => tracker.assertTechnicalDesignAttachments()).toThrow(
      /GitHub tracker does not support attaching files to a technical design/,
    );
    await expect(tracker.addTechnicalDesignAttachment()).rejects.toThrow(/--tracker jira/);
  });
});

describe("GitHubTracker.getTicket status precedence", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ["closed", ["ticket", "status:in-review"], "closed"],
    ["open", ["ticket", "status:in-review"], "in-review"],
    ["open", ["ticket"], "open"],
    ["closed", ["ticket"], "closed"],
  ])("reads a %s issue labelled %j as %s", async (state, labels, expected) => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockGet = vi.mocked(tracker.octokit.rest.issues.get);
    // @ts-expect-error — accessing private field for test setup
    const mockListComments = vi.mocked(tracker.octokit.rest.issues.listComments);
    // @ts-expect-error — accessing private field for test setup
    const mockRequest = vi.mocked(tracker.octokit.request);
    mockGet.mockResolvedValueOnce({
      data: {
        number: 7,
        state,
        labels: labels.map((name) => ({ name })),
        title: "Fix login",
        body: "",
        updated_at: "2026-01-01T00:00:00Z",
        assignee: null,
        user: { login: "alice" },
        type: { name: "Bug" },
      },
    } as never);
    mockListComments.mockResolvedValueOnce({ data: [] } as never);
    mockRequest.mockResolvedValue({ data: [] } as never);

    const ticket = await tracker.getTicket("7");

    expect(ticket.status).toBe(expected);
    expect(new TicketStatusClassifier().isDone(ticket.status)).toBe(state === "closed");
  });
});

describe("GitHubTracker with a token callback", () => {
  beforeEach(() => vi.clearAllMocks());

  it("routes REST and GraphQL requests through one signing hook and mints nothing at construction", async () => {
    const token = vi.fn(async () => "ghs_install");
    const tracker = new GitHubTaskTracker({ token, owner: "acme", repo: "proj" });
    expect(token).not.toHaveBeenCalled();

    // @ts-expect-error — accessing private field for test setup
    const wrap = vi.mocked(tracker.octokit.hook.wrap);
    expect(wrap).toHaveBeenCalledWith("request", expect.any(Function));
    const restHook = wrap.mock.calls[0]?.[1] as unknown as (
      request: (options: object) => Promise<unknown>,
      options: object,
    ) => Promise<unknown>;
    const restRequest = vi.fn(async () => "ok");
    await restHook(restRequest, {});
    expect(restRequest).toHaveBeenCalledWith({ headers: { authorization: "token ghs_install" } });

    const defaultsCall = vi.mocked(graphql.defaults).mock.calls.at(-1)?.[0] as unknown as {
      request: { hook: (request: (options: object) => Promise<unknown>, options: object) => Promise<unknown> };
    };
    const gqlRequest = vi.fn(async () => "ok");
    await defaultsCall.request.hook(gqlRequest, {});
    expect(gqlRequest).toHaveBeenCalledWith({ headers: { authorization: "token ghs_install" } });
  });
});

describe("GitHubTracker sandbox", () => {
  beforeEach(() => vi.clearAllMocks());

  const issueWith = (body: string) =>
    ({ data: { number: 7, state: "open", labels: [], title: "T", body, assignee: null, updated_at: "2026-01-01T00:00:00Z" } }) as never;

  it.each(["createTicket", "createEpic"] as const)("round-trips it through %s", async (create) => {
    const tracker = makeTracker();
    // @ts-expect-error — accessing private field for test setup
    const mockCreate = vi.mocked(tracker.octokit.rest.issues.create);
    mockCreate.mockImplementation((request) => Promise.resolve(issueWith((request as { body: string }).body)));

    const created = await tracker[create]({ title: "T", body: "b", labels: [], metadata: { sandbox: "host" } });

    expect(created.metadata).toEqual({ sandbox: "host" });
  });

  it.each(["updateTicketMetadata", "updateEpicMetadata"] as const)("adds it with %s, leaving the body's text as it was", async (update) => {
    const tracker = makeTracker();
    const { get, update: write } = clients(tracker);
    get.mockResolvedValue(issueWith("Human text"));

    await tracker[update]("7", { sandbox: "host" });

    const sent = (write.mock.calls[0]?.[0] as { body: string }).body;
    expect(sent.startsWith("Human text\n\n")).toBe(true);
    expect(new BodyMetadataService().parse(sent)).toEqual({ sandbox: "host" });
  });
});

describe("GitHubTracker sandbox reads", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(["getTicket", "getEpic"] as const)("returns it from %s", async (read) => {
    const tracker = makeTracker();
    const { get, listComments, request } = clients(tracker);
    const body = new BodyMetadataService().splice("b", { sandbox: "host" });
    get.mockResolvedValue({ data: { number: 7, state: "open", labels: [], title: "T", body, assignee: null, updated_at: "2026-01-01T00:00:00Z" } } as never);
    listComments.mockResolvedValue({ data: [] } as never);
    request.mockResolvedValue({ data: [] } as never);

    const entity = await tracker[read]("7");

    expect(entity.metadata).toEqual({ sandbox: "host" });
  });
});

describe("GitHubTaskTracker with a token that lacks a scope", () => {
  const refusal = (scope: string): Error =>
    Object.assign(new Error("Request failed due to following response errors"), {
      errors: [
        {
          type: "INSUFFICIENT_SCOPES",
          message: `Your token has not been granted the required scopes to execute this query. The 'projectV2' field requires one of the following scopes: ['${scope}'], but your token has only been granted the: ['repo'] scopes.`,
        },
      ],
    });

  it.each([
    ["gh-login", "read:project", 'The gh login lacks the "project" scope. Add it with: gh auth refresh --hostname github.com --scopes project'],
    ["token", "read:project", 'The GitHub token lacks the "project" scope. Add the scope to that token (GITHUB_TOKEN on the command line).'],
    ["gh-login", "read:org", "gh auth refresh --hostname github.com --scopes read:org"],
  ] as const)("names the scope for a %s refused %s", async (signIn, scope, message) => {
    const tracker = new GitHubTaskTracker({ token: "tok", signIn, owner: "acme", repo: "proj" });
    clients(tracker).gql.mockRejectedValue(refusal(scope));

    await expect(tracker.getEpicProgress("1")).rejects.toThrow(message);
  });

  it("keeps the partial write as the outer error", async () => {
    const tracker = new GitHubTaskTracker({ token: "tok", signIn: "gh-login", owner: "acme", repo: "proj" });
    clients(tracker)
      .gql.mockResolvedValueOnce({ repository: { id: "R", owner: { id: "O" } } })
      .mockResolvedValueOnce({ createProjectV2: { projectV2: { id: "P", number: 3, title: "t" } } })
      .mockRejectedValueOnce(refusal("project"));

    await expect(tracker.createInitiative({ title: "t", body: "b" })).rejects.toMatchObject({
      name: "TaskTrackerPartialWriteError",
      id: "3",
      cause: { name: "GitHubMissingScopeError" },
    });
  });
});
