import { describe, it, expect, vi, beforeEach } from "vitest";
import { adfBuilder, type AdfDocNode } from "../adf.js";
import { jiraAdfMetadataService } from "../adf-metadata.js";
import { markdownAdfConverter } from "../markdown-adf.js";
import type { EntityMetadata } from "../../task-tracker/task-tracker.js";

const request = vi.hoisted(() => vi.fn());
vi.mock("../jira-client.js", () => ({
  JiraClient: class {
    request = request;
  },
}));

import { JiraApiError } from "../jira-api-error.js";
import { JiraTaskTracker } from "../jira-task-tracker.js";
import { noTicketShapes } from "./no-ticket-shapes.js";

const makeTracker = () =>
  new JiraTaskTracker({ ticketShapes: noTicketShapes,
    token: "tok",
    host: "acme.atlassian.net",
    email: "me@acme.com",
    project: "PROJ",
  });

const descriptionWith = (body: string, metadata: Partial<EntityMetadata>): AdfDocNode =>
  jiraAdfMetadataService.splice(adfBuilder.doc(body), metadata);

const issue = (
  key: string,
  fields: {
    summary?: string;
    status?: string;
    labels?: string[];
    assignee?: string | null;
    reporter?: string;
    issuetype?: string;
    attachment?: unknown[];
    description?: AdfDocNode;
    parent?: string;
    issuelinks?: unknown[];
  },
) => ({
  id: `id-${key}`,
  key,
  fields: {
    summary: fields.summary ?? "Summary",
    status: { name: fields.status ?? "To Do" },
    labels: fields.labels ?? [],
    assignee: fields.assignee === undefined ? null : { accountId: fields.assignee },
    description: fields.description ?? null,
    updated: "2026-07-10T00:00:00.000Z",
    ...(fields.parent !== undefined ? { parent: { key: fields.parent } } : {}),
    ...(fields.reporter !== undefined ? { reporter: { accountId: fields.reporter } } : {}),
    ...(fields.issuetype !== undefined ? { issuetype: { name: fields.issuetype } } : {}),
    ...(fields.attachment !== undefined ? { attachment: fields.attachment } : {}),
    issuelinks: fields.issuelinks ?? [],
  },
});

const createMeta = {
  issueTypes: [
    { id: "10000", name: "Epic" },
    { id: "10001", name: "Story" },
    { id: "10002", name: "Bug" },
  ],
};
const blocksLinkTypes = {
  issueLinkTypes: [{ id: "1", name: "Blocks", inward: "is blocked by", outward: "blocks" }],
};

const postCallBody = (): { fields: Record<string, unknown> } => {
  const call = request.mock.calls.find(([method, path]) => method === "POST" && path === "/issue");
  return call?.[2] as { fields: Record<string, unknown> };
};

describe("JiraTaskTracker.createEpic", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("creates an Epic-typed issue with metadata spliced into the description", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (path.startsWith("/issue/createmeta")) return Promise.resolve(createMeta);
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "POST" && path === "/issue")
        return Promise.resolve({ id: "id-PROJ-1", key: "PROJ-1" });
      if (method === "GET" && path === "/issue/PROJ-1")
        return Promise.resolve(
          issue("PROJ-1", {
            summary: "My Epic",
            description: descriptionWith("Epic body", { notes: "ctx" }),
          }),
        );
      if (method === "GET" && path === "/search/jql") return Promise.resolve({ issues: [] });
      throw new Error(`unexpected ${method} ${path}`);
    });

    const epic = await makeTracker().createEpic({
      title: "My Epic",
      body: "Epic body",
      labels: [],
      metadata: { notes: "ctx" },
    });

    expect(epic.id).toBe("PROJ-1");
    expect(epic.title).toBe("My Epic");
    expect(epic.size).toBe("epic");
    expect(epic.metadata).toEqual({ notes: "ctx" });
    expect(epic.childIssues).toEqual([]);

    const body = postCallBody();
    expect(body.fields["issuetype"]).toEqual({ name: "Epic" });
    expect(body.fields["project"]).toEqual({ key: "PROJ" });
    expect(jiraAdfMetadataService.parse(body.fields["description"] as AdfDocNode)).toEqual({
      notes: "ctx",
    });
  });

  it("throws a clear error when the Epic issue type is unavailable", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (path.startsWith("/issue/createmeta"))
        return Promise.resolve({ issueTypes: [{ id: "10001", name: "Story" }] });
      throw new Error(`unexpected ${method} ${path}`);
    });

    await expect(makeTracker().createEpic({ title: "X", body: "b", labels: [] })).rejects.toThrow(
      /Epic.*not available in project PROJ/,
    );
  });
});

describe("JiraTaskTracker.createTicket", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("creates a Story with parent, labels, and assignee set", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (path.startsWith("/issue/createmeta")) return Promise.resolve(createMeta);
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "POST" && path === "/issue")
        return Promise.resolve({ id: "id-PROJ-2", key: "PROJ-2" });
      if (method === "GET" && path === "/issue/PROJ-2")
        return Promise.resolve(
          issue("PROJ-2", {
            summary: "A ticket",
            parent: "PROJ-1",
            assignee: "acct-1",
            labels: ["backend"],
          }),
        );
      throw new Error(`unexpected ${method} ${path}`);
    });

    const ticket = await makeTracker().createTicket({
      title: "A ticket",
      body: "do the thing",
      epicId: "PROJ-1",
      labels: ["backend"],
      assignee: "acct-1",
    });

    expect(ticket.id).toBe("PROJ-2");
    expect(ticket.assignee).toBe("acct-1");
    expect(ticket.labels).toEqual(["backend"]);

    const body = postCallBody();
    expect(body.fields["issuetype"]).toEqual({ name: "Story" });
    expect(body.fields["parent"]).toEqual({ key: "PROJ-1" });
    expect(body.fields["assignee"]).toEqual({ accountId: "acct-1" });
    expect(body.fields["labels"]).toEqual(["backend"]);
  });

  it("stores the repository in the description's LLM Context block", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (path.startsWith("/issue/createmeta")) return Promise.resolve(createMeta);
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "POST" && path === "/issue")
        return Promise.resolve({ id: "id-PROJ-2", key: "PROJ-2" });
      if (method === "GET" && path === "/issue/PROJ-2")
        return Promise.resolve(
          issue("PROJ-2", { description: descriptionWith("b", { repository: "acme/widget" }) }),
        );
      throw new Error(`unexpected ${method} ${path}`);
    });

    const ticket = await makeTracker().createTicket({
      title: "A ticket",
      body: "b",
      labels: [],
      repository: "acme/widget",
    });

    expect(JSON.stringify(postCallBody().fields["description"])).toContain("repository: acme/widget");
    expect(ticket.repository).toBe("acme/widget");
  });

  it("creates a Bug-typed issue for kind bug", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (path.startsWith("/issue/createmeta")) return Promise.resolve(createMeta);
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "POST" && path === "/issue")
        return Promise.resolve({ id: "id-PROJ-4", key: "PROJ-4" });
      if (method === "GET" && path === "/issue/PROJ-4")
        return Promise.resolve(issue("PROJ-4", { summary: "Crash", issuetype: "Bug" }));
      throw new Error(`unexpected ${method} ${path}`);
    });

    await makeTracker().createTicket({ title: "Crash", body: "b", labels: [], kind: "bug" });

    expect(postCallBody().fields["issuetype"]).toEqual({ name: "Bug" });
  });

  describe("on a project without a Bug type", () => {
    const noBugMeta = {
      issueTypes: [
        { id: "10000", name: "Epic" },
        { id: "10001", name: "Story" },
      ],
    };
    const mockNoBug = () =>
      request.mockImplementation((method: string, path: string) => {
        if (path.startsWith("/issue/createmeta")) return Promise.resolve(noBugMeta);
        if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
        if (method === "POST" && path === "/issue")
          return Promise.resolve({ id: "id-PROJ-4", key: "PROJ-4" });
        if (method === "GET" && path === "/issue/PROJ-4")
          return Promise.resolve(issue("PROJ-4", { summary: "Crash", issuetype: "Story" }));
        throw new Error(`unexpected ${method} ${path}`);
      });

    it("creates a Story with metadata kind bug when the bug kind was inferred", async () => {
      mockNoBug();

      await makeTracker().createTicket({
        title: "Crash",
        body: "b",
        labels: [],
        kind: "bug",
        kindInferred: true,
        metadata: { kind: "bug" },
      });

      expect(postCallBody().fields["issuetype"]).toEqual({ name: "Story" });
      const description = postCallBody().fields["description"] as AdfDocNode;
      expect(jiraAdfMetadataService.parse(description)).toEqual({ kind: "bug" });
    });

    it("still fails for an explicit kind bug", async () => {
      mockNoBug();

      await expect(
        makeTracker().createTicket({ title: "Crash", body: "b", labels: [], kind: "bug" }),
      ).rejects.toThrow('Issue type "Bug" is not available');
    });
  });

  it("reads issue type and metadata with a narrow issue read", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === "/issue/PROJ-5")
        return Promise.resolve(
          issue("PROJ-5", {
            issuetype: "Bug",
            description: descriptionWith("body", { kind: "bug" }),
          }),
        );
      throw new Error(`unexpected ${method} ${path}`);
    });

    await expect(makeTracker().getTicketFormatSignals("PROJ-5")).resolves.toEqual({
      issueType: "Bug",
      metadata: { kind: "bug" },
    });
    expect(request).toHaveBeenCalledWith("GET", "/issue/PROJ-5", undefined, {
      fields: "issuetype,description",
    });
  });

  it("omits parent entirely when no epicId is given", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (path.startsWith("/issue/createmeta")) return Promise.resolve(createMeta);
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "POST" && path === "/issue")
        return Promise.resolve({ id: "id-PROJ-3", key: "PROJ-3" });
      if (method === "GET" && path === "/issue/PROJ-3")
        return Promise.resolve(issue("PROJ-3", { summary: "Standalone" }));
      throw new Error(`unexpected ${method} ${path}`);
    });

    const ticket = await makeTracker().createTicket({
      title: "Standalone",
      body: "do the thing",
      labels: [],
    });

    expect(ticket.id).toBe("PROJ-3");
    expect(ticket.size).toBe("ticket");

    const body = postCallBody();
    expect(body.fields["issuetype"]).toEqual({ name: "Story" });
    // Jira rejects `parent: {}`, so the key has to be absent rather than undefined.
    expect(body.fields).not.toHaveProperty("parent");
  });

  it("preserves the created issue identity when the follow-up read fails", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (path.startsWith("/issue/createmeta")) return Promise.resolve(createMeta);
      if (method === "POST" && path === "/issue")
        return Promise.resolve({ id: "id-PROJ-4", key: "PROJ-4" });
      if (method === "GET" && path === "/issue/PROJ-4")
        throw new Error("follow-up read unavailable");
      throw new Error(`unexpected ${method} ${path}`);
    });

    await expect(
      makeTracker().createTicket({ title: "Created once", body: "Body", labels: [] }),
    ).rejects.toMatchObject({
      name: "TaskTrackerPartialWriteError",
      id: "PROJ-4",
      message: "follow-up read unavailable",
    });
  });
});

describe("JiraTaskTracker markdown ⇄ ADF descriptions", () => {
  beforeEach(() => {
    request.mockReset();
  });

  const layeredBody = [
    "## Problem Statement",
    "",
    "Markdown renders raw in Jira.",
    "",
    "- [ ] renders formatted",
    "",
    "<details><summary>Guided Walkthrough</summary>",
    "",
    "```sh",
    "npm test",
    "```",
    "",
    "</details>",
  ].join("\n");

  it("stores structured ADF on create and returns the original markdown on get", async () => {
    let storedDescription: AdfDocNode | undefined;
    request.mockImplementation((method: string, path: string, body?: unknown) => {
      if (path.startsWith("/issue/createmeta")) return Promise.resolve(createMeta);
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "POST" && path === "/issue") {
        storedDescription = (body as { fields: { description: AdfDocNode } }).fields.description;
        return Promise.resolve({ id: "id-PROJ-4", key: "PROJ-4" });
      }
      if (method === "GET" && path === "/issue/PROJ-4")
        return Promise.resolve(
          issue("PROJ-4", {
            summary: "Structured",
            ...(storedDescription !== undefined ? { description: storedDescription } : {}),
          }),
        );
      throw new Error(`unexpected ${method} ${path}`);
    });

    const ticket = await makeTracker().createTicket({
      title: "Structured",
      body: layeredBody,
      epicId: "PROJ-1",
      labels: [],
      metadata: { notes: "ctx" },
    });

    const types = (storedDescription?.content ?? []).map((node) => node.type);
    expect(types).toContain("heading");
    expect(types).toContain("taskList");
    expect(types).toContain("expand");
    expect(types.filter((t) => t === "paragraph").length).toBeGreaterThan(0);

    expect(ticket.body).toBe(layeredBody);
    expect(ticket.metadata).toEqual({ notes: "ctx" });
  });

  it("folds a body-borne LLM Context details block into the single metadata expand", async () => {
    const bodyWithMetadataBlock = `intro\n\n<details>\n<summary>LLM Context</summary>\n\n\`\`\`yaml\nnotes: from-body\n\`\`\`\n\n</details>`;
    let storedDescription: AdfDocNode | undefined;
    request.mockImplementation((method: string, path: string, body?: unknown) => {
      if (path.startsWith("/issue/createmeta")) return Promise.resolve(createMeta);
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "POST" && path === "/issue") {
        storedDescription = (body as { fields: { description: AdfDocNode } }).fields.description;
        return Promise.resolve({ id: "id-PROJ-5", key: "PROJ-5" });
      }
      if (method === "GET" && path === "/issue/PROJ-5")
        return Promise.resolve(
          issue("PROJ-5", {
            ...(storedDescription !== undefined ? { description: storedDescription } : {}),
          }),
        );
      throw new Error(`unexpected ${method} ${path}`);
    });

    const ticket = await makeTracker().createTicket({
      title: "T",
      body: bodyWithMetadataBlock,
      epicId: "PROJ-1",
      labels: [],
    });

    const expands = (storedDescription?.content ?? []).filter((node) => node.type === "expand");
    expect(expands).toHaveLength(1);
    expect(ticket.metadata).toEqual({ notes: "from-body" });
    expect(ticket.body).toBe("intro");
  });
});

describe("JiraTaskTracker.updateTicketDescription", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("rewrites the body, preserves the existing metadata, and sets summary + labels", async () => {
    let stored = descriptionWith("old body", { tddId: 5 });
    request.mockImplementation((method: string, path: string, body?: unknown) => {
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "GET" && path === "/issue/PROJ-2")
        return Promise.resolve(
          issue("PROJ-2", { summary: "New Title", description: stored, labels: ["x"] }),
        );
      if (method === "PUT" && path === "/issue/PROJ-2") {
        stored = (body as { fields: { description: AdfDocNode } }).fields.description;
        return Promise.resolve(undefined);
      }
      throw new Error(`unexpected ${method} ${path}`);
    });

    const ticket = await makeTracker().updateTicketDescription("PROJ-2", {
      body: "new body",
      title: "New Title",
      labels: ["x"],
    });

    const put = request.mock.calls.find(
      ([method, path]) => method === "PUT" && path === "/issue/PROJ-2",
    );
    const fields = (put?.[2] as { fields: Record<string, unknown> }).fields;
    expect(fields["summary"]).toBe("New Title");
    expect(fields["labels"]).toEqual(["x"]);
    expect(jiraAdfMetadataService.parse(fields["description"] as AdfDocNode)).toEqual({ tddId: 5 });
    expect(ticket.body).toBe("new body");
    expect(ticket.metadata).toEqual({ tddId: 5 });
  });

  it("omits summary and labels from the update when title/labels are not supplied", async () => {
    let stored = descriptionWith("old body", { tddId: 5 });
    request.mockImplementation((method: string, path: string, body?: unknown) => {
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "GET" && path === "/issue/PROJ-2")
        return Promise.resolve(issue("PROJ-2", { description: stored }));
      if (method === "PUT" && path === "/issue/PROJ-2") {
        stored = (body as { fields: { description: AdfDocNode } }).fields.description;
        return Promise.resolve(undefined);
      }
      throw new Error(`unexpected ${method} ${path}`);
    });

    await makeTracker().updateTicketDescription("PROJ-2", { body: "new body" });

    const put = request.mock.calls.find(
      ([method, path]) => method === "PUT" && path === "/issue/PROJ-2",
    );
    const fields = (put?.[2] as { fields: Record<string, unknown> }).fields;
    expect(fields).not.toHaveProperty("summary");
    expect(fields).not.toHaveProperty("labels");
  });
});

describe("JiraTaskTracker.updateEpicDescription", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("rewrites the epic body while preserving its metadata block", async () => {
    let stored = descriptionWith("old body", { notes: "keep me" });
    request.mockImplementation((method: string, path: string, body?: unknown) => {
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "GET" && path === "/issue/PROJ-1")
        return Promise.resolve(issue("PROJ-1", { summary: "Epic", description: stored }));
      if (method === "GET" && path === "/search/jql") return Promise.resolve({ issues: [] });
      if (method === "PUT" && path === "/issue/PROJ-1") {
        stored = (body as { fields: { description: AdfDocNode } }).fields.description;
        return Promise.resolve(undefined);
      }
      throw new Error(`unexpected ${method} ${path}`);
    });

    const epic = await makeTracker().updateEpicDescription("PROJ-1", {
      body: "brand new epic body",
    });

    const put = request.mock.calls.find(
      ([method, path]) => method === "PUT" && path === "/issue/PROJ-1",
    );
    const fields = (put?.[2] as { fields: Record<string, unknown> }).fields;
    expect(jiraAdfMetadataService.parse(fields["description"] as AdfDocNode)).toEqual({
      notes: "keep me",
    });
    expect(epic.body).toBe("brand new epic body");
    expect(epic.metadata).toEqual({ notes: "keep me" });
  });
});

describe("JiraTaskTracker.updateInitiativeDescription", () => {
  beforeEach(() => {
    request.mockReset();
  });

  const linkTypes = {
    issueLinkTypes: [
      { id: "1", name: "Blocks", inward: "is blocked by", outward: "blocks" },
      { id: "2", name: "Polaris issue link", inward: "is implemented by", outward: "implements" },
    ],
  };

  it("writes an unmarked idea's body with no metadata block and sets the summary", async () => {
    let stored = jiraAdfMetadataService.splice(adfBuilder.doc("old idea"), {});
    request.mockImplementation((method: string, path: string, body?: unknown) => {
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(linkTypes);
      if (method === "GET" && path === "/issue/PROJ-7")
        return Promise.resolve({ ...issue("PROJ-7", { summary: "Idea", description: stored }) });
      if (method === "PUT" && path === "/issue/PROJ-7") {
        stored = (body as { fields: { description: AdfDocNode } }).fields.description;
        return Promise.resolve(undefined);
      }
      throw new Error(`unexpected ${method} ${path}`);
    });

    const initiative = await makeTracker().updateInitiativeDescription("PROJ-7", {
      body: "new idea body",
      title: "New Idea",
    });

    const put = request.mock.calls.find(
      ([method, path]) => method === "PUT" && path === "/issue/PROJ-7",
    );
    const fields = (put?.[2] as { fields: Record<string, unknown> }).fields;
    expect(fields["summary"]).toBe("New Idea");
    const description = fields["description"] as AdfDocNode;
    expect(description.content.some((node) => node.type === "expand")).toBe(false);
    expect(initiative.body).toBe("new idea body");
  });
});

describe("JiraTaskTracker.getEpic", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("populates childIssues with the planner trio {id, status, blockedBy} via a parent JQL search", async () => {
    const child = issue("PROJ-3", {
      status: "In Progress",
      issuelinks: [{ type: { name: "Blocks" }, inwardIssue: { key: "PROJ-9" } }],
    });
    request.mockImplementation(
      (method: string, path: string, _body?: unknown, params?: Record<string, unknown>) => {
        if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
        if (method === "GET" && path === "/issue/PROJ-1")
          return Promise.resolve(
            issue("PROJ-1", { summary: "Epic", description: descriptionWith("body", {}) }),
          );
        if (method === "GET" && path === "/search/jql") {
          expect(params?.["jql"]).toBe("parent = PROJ-1");
          return Promise.resolve({ issues: [child], total: 1, startAt: 0, maxResults: 100 });
        }
        throw new Error(`unexpected ${method} ${path}`);
      },
    );

    const epic = await makeTracker().getEpic("PROJ-1");

    expect(epic.childIssues).toHaveLength(1);
    const [c] = epic.childIssues;
    expect(c?.id).toBe("PROJ-3");
    expect(c?.status).toBe("In Progress");
    expect(c?.blockedBy).toEqual(["PROJ-9"]);
  });

  it("carries attachments, reporter, and issueType on children while the epic request stays lean", async () => {
    const child = issue("PROJ-3", {
      reporter: "acct-42",
      issuetype: "Story",
      attachment: [{ id: "200", filename: "log.txt", mimeType: "text/plain" }],
    });
    request.mockImplementation(
      (method: string, path: string, _body?: unknown, params?: Record<string, unknown>) => {
        if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
        if (method === "GET" && path === "/issue/PROJ-1")
          return Promise.resolve(
            issue("PROJ-1", { summary: "Epic", description: descriptionWith("body", {}) }),
          );
        if (method === "GET" && path === "/search/jql") {
          expect(params?.["fields"]).toContain("attachment,reporter,issuetype");
          return Promise.resolve({ issues: [child], total: 1, startAt: 0, maxResults: 100 });
        }
        throw new Error(`unexpected ${method} ${path}`);
      },
    );

    const epic = await makeTracker().getEpic("PROJ-1");

    const [c] = epic.childIssues;
    expect(c?.reporter).toBe("acct-42");
    expect(c?.issueType).toBe("Story");
    expect(c?.attachments).toEqual([{ id: "200", filename: "log.txt", mimeType: "text/plain" }]);

    const epicGet = request.mock.calls.find(
      ([method, path]) => method === "GET" && path === "/issue/PROJ-1",
    );
    const epicParams = epicGet?.[3] as { fields: string };
    expect(epicParams.fields).not.toContain("attachment");
  });
});

describe("JiraTaskTracker.getTicket", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("round-trips metadata from the description and derives blockedBy/blocking from Blocks links", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "GET" && path === "/issue/PROJ-2")
        return Promise.resolve(
          issue("PROJ-2", {
            summary: "Ticket",
            assignee: "acct-7",
            description: descriptionWith("the body", { tddId: 5 }),
            issuelinks: [
              { type: { name: "Blocks" }, inwardIssue: { key: "PROJ-8" } },
              { type: { name: "Blocks" }, outwardIssue: { key: "PROJ-9" } },
              { type: { name: "Relates" }, outwardIssue: { key: "PROJ-10" } },
            ],
          }),
        );
      throw new Error(`unexpected ${method} ${path}`);
    });

    const ticket = await makeTracker().getTicket("PROJ-2");

    expect(ticket.size).toBe("ticket");
    expect(ticket.metadata).toEqual({ tddId: 5 });
    expect(ticket.body).toBe("the body");
    expect(ticket.assignee).toBe("acct-7");
    expect(ticket.blockedBy).toEqual(["PROJ-8"]);
    expect(ticket.blocking).toEqual(["PROJ-9"]);
  });

  it.each([
    ["a stored repository", { repository: "acme/widget" }, "acme/widget"],
    ["a malformed stored repository", { repository: "not a slug" }, null],
    ["a numeric stored repository", { repository: 5 }, null],
    ["a list stored repository", { repository: ["acme/widget"] }, null],
    ["a map stored repository", { repository: { name: "acme/widget" } }, null],
    ["no stored repository", { tddId: 5 }, null],
  ])("reads %s as the ticket's repository", async (_name, metadata, expected) => {
    request.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "GET" && path === "/issue/PROJ-2")
        return Promise.resolve(issue("PROJ-2", { description: descriptionWith("the body", metadata) }));
      throw new Error(`unexpected ${method} ${path}`);
    });

    const ticket = await makeTracker().getTicket("PROJ-2");

    expect(ticket.repository).toBe(expected);
  });

  it("maps attachments, reporter accountId, and issue type name, and requests the extra fields", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "GET" && path === "/issue/PROJ-2")
        return Promise.resolve(
          issue("PROJ-2", {
            reporter: "acct-42",
            issuetype: "Bug",
            attachment: [
              { id: "100", filename: "shot.png", mimeType: "image/png", size: 2048 },
              { id: "101" },
            ],
          }),
        );
      throw new Error(`unexpected ${method} ${path}`);
    });

    const ticket = await makeTracker().getTicket("PROJ-2");

    expect(ticket.reporter).toBe("acct-42");
    expect(ticket.issueType).toBe("Bug");
    expect(ticket.attachments).toEqual([
      { id: "100", filename: "shot.png", mimeType: "image/png", size: 2048 },
      { id: "101", filename: "", mimeType: "application/octet-stream" },
    ]);

    const get = request.mock.calls.find(
      ([method, path]) => method === "GET" && path === "/issue/PROJ-2",
    );
    const params = get?.[3] as { fields: string };
    expect(params.fields).toContain("attachment,reporter,issuetype");
  });

  it('defaults reporter to null and issueType to "unknown" when the fields are absent', async () => {
    request.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "GET" && path === "/issue/PROJ-2") return Promise.resolve(issue("PROJ-2", {}));
      throw new Error(`unexpected ${method} ${path}`);
    });

    const ticket = await makeTracker().getTicket("PROJ-2");

    expect(ticket.reporter).toBeNull();
    expect(ticket.issueType).toBe("unknown");
    expect(ticket.attachments).toEqual([]);
  });
});

describe("JiraTaskTracker.linkTicketToEpic", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("no-ops when the ticket is already parented to the epic", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === "/issue/PROJ-2")
        return Promise.resolve(issue("PROJ-2", { parent: "PROJ-1" }));
      throw new Error(`unexpected ${method} ${path}`);
    });

    await makeTracker().linkTicketToEpic("PROJ-2", "PROJ-1");

    expect(request.mock.calls.some(([method]) => method === "PUT")).toBe(false);
  });

  it("sets the parent when the ticket is unparented or parented elsewhere", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === "/issue/PROJ-2")
        return Promise.resolve(issue("PROJ-2", { parent: "PROJ-99" }));
      if (method === "PUT" && path === "/issue/PROJ-2") return Promise.resolve(undefined);
      throw new Error(`unexpected ${method} ${path}`);
    });

    await makeTracker().linkTicketToEpic("PROJ-2", "PROJ-1");

    const put = request.mock.calls.find(([method]) => method === "PUT");
    expect(put?.[2]).toEqual({ fields: { parent: { key: "PROJ-1" } } });
  });
});

describe("JiraTaskTracker.transitionTicket", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it("resolves the transition whose target status matches (case-insensitively) and POSTs its id", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === "/issue/PROJ-1/transitions") {
        return Promise.resolve({
          transitions: [
            { id: "21", name: "In Progress", to: { name: "In Progress" } },
            { id: "31", name: "In Review", to: { name: "In Review" } },
          ],
        });
      }
      return Promise.resolve(undefined);
    });

    await makeTracker().transitionTicket("PROJ-1", "in review");

    const post = request.mock.calls.find(
      ([method, path]) => method === "POST" && path === "/issue/PROJ-1/transitions",
    );
    expect(post?.[2]).toEqual({ transition: { id: "31" } });
  });

  it("throws with the available targets when no transition reaches the requested status", async () => {
    request.mockImplementation((method: string, path: string) => {
      if (method === "GET" && path === "/issue/PROJ-1/transitions") {
        return Promise.resolve({
          transitions: [{ id: "21", name: "In Progress", to: { name: "In Progress" } }],
        });
      }
      return Promise.resolve(undefined);
    });

    await expect(makeTracker().transitionTicket("PROJ-1", "Done")).rejects.toThrow(
      /available: In Progress/,
    );
    expect(request.mock.calls.some(([method]) => method === "POST")).toBe(false);
  });
});

describe("JiraTaskTracker sandbox", () => {
  beforeEach(() => {
    request.mockReset();
  });

  it.each([
    ["createTicket", "getTicket"],
    ["createEpic", "getEpic"],
  ] as const)("round-trips it through %s and %s", async (create, get) => {
    let stored = descriptionWith("body", {});
    request.mockImplementation((method: string, path: string, body?: unknown) => {
      if (path.startsWith("/issue/createmeta")) return Promise.resolve(createMeta);
      if (method === "GET" && path === "/issueLinkType") return Promise.resolve(blocksLinkTypes);
      if (method === "GET" && path === "/search/jql") return Promise.resolve({ issues: [] });
      if (method === "POST" && path === "/issue") {
        stored = (body as { fields: { description: AdfDocNode } }).fields.description;
        return Promise.resolve({ id: "id-PROJ-1", key: "PROJ-1" });
      }
      if (method === "GET" && path === "/issue/PROJ-1")
        return Promise.resolve(issue("PROJ-1", { description: stored }));
      throw new Error(`unexpected ${method} ${path}`);
    });
    const tracker = makeTracker();

    await tracker[create]({ title: "T", body: "body", labels: [], metadata: { sandbox: "host" } });
    const read = await tracker[get]("PROJ-1");

    expect(read.metadata).toEqual({ sandbox: "host" });
  });
});

describe("JiraTaskTracker create reporter", () => {
  beforeEach(() => {
    request.mockReset();
  });

  const site = { token: "tok", host: "acme.atlassian.net", email: "me@acme.com", project: "PROJ", jpdProject: "DISC" };
  const reporting = (defaultReporter?: string) =>
    new JiraTaskTracker({
      ...site,
      ticketShapes: noTicketShapes,
      ...(defaultReporter === undefined ? {} : { defaultReporter }),
    });

  const refusal = (status: number, field = "reporter") =>
    new JiraApiError(status, [], { [field]: "You do not have permission to modify reporter in this project." });

  const posts = () =>
    request.mock.calls
      .filter(([method, path]) => method === "POST" && path === "/issue")
      .map((call) => (call[2] as { fields: Record<string, unknown> }).fields);

  const installJira = (
    options: {
      refuseWith?: Error;
      retryError?: Error;
      user?: () => Promise<unknown>;
      readBack?: () => Promise<unknown>;
    } = {},
  ) => {
    request.mockImplementation((method: string, path: string, body?: { fields: Record<string, unknown> }) => {
      if (path.startsWith("/issue/createmeta")) return Promise.resolve(createMeta);
      if (method === "GET" && path === "/issueLinkType")
        return Promise.resolve({
          issueLinkTypes: [
            ...blocksLinkTypes.issueLinkTypes,
            { id: "2", name: "Polaris issue link", inward: "is implemented by", outward: "implements" },
          ],
        });
      if (method === "GET" && path === "/project/DISC") return Promise.resolve({ projectTypeKey: "product_discovery" });
      if (method === "POST" && path === "/issue") {
        if (body?.fields["reporter"] !== undefined && options.refuseWith !== undefined)
          return Promise.reject(options.refuseWith);
        if (body?.fields["reporter"] === undefined && options.retryError !== undefined)
          return Promise.reject(options.retryError);
        return Promise.resolve({ id: "id-PROJ-9", key: "PROJ-9" });
      }
      if (method === "GET" && path === "/user")
        return options.user?.() ?? Promise.resolve({ accountId: "acct-7", displayName: "Ada Lovelace" });
      if (method === "GET" && path === "/issue/PROJ-9")
        return options.readBack?.() ?? Promise.resolve(issue("PROJ-9", {}));
      if (method === "GET" && path === "/search/jql") return Promise.resolve({ issues: [] });
      throw new Error(`unexpected ${method} ${path}`);
    });
  };

  const newTicket = { title: "T", body: "do the thing", labels: [] };

  it.each([
    ["the given reporter", undefined, "acct-7", { id: "acct-7" }],
    ["the default reporter", "acct-default", undefined, { id: "acct-default" }],
    ["the given reporter over the default", "acct-default", "acct-7", { id: "acct-7" }],
    ["no reporter when neither is set", undefined, undefined, undefined],
  ])("sends %s", async (_, defaultReporter, given, sent) => {
    installJira();

    const ticket = await reporting(defaultReporter).createTicket({
      ...newTicket,
      ...(given === undefined ? {} : { reporter: given }),
    });

    expect(posts()).toHaveLength(1);
    expect(posts()[0]?.["reporter"]).toEqual(sent);
    expect(ticket.warnings).toBeUndefined();
  });

  it.each([400, 403])("creates without the reporter after a %i refusal and says who asked", async (status) => {
    installJira({ refuseWith: refusal(status) });

    const ticket = await reporting().createTicket({ ...newTicket, reporter: "acct-7" });

    expect(posts()).toHaveLength(2);
    expect(posts()[1]).not.toHaveProperty("reporter");
    const description = posts()[1]?.["description"] as AdfDocNode;
    expect(description.content[0]).toEqual({
      type: "paragraph",
      content: [
        { type: "text", text: "Requested by:", marks: [{ type: "strong" }] },
        { type: "text", text: " Ada Lovelace" },
      ],
    });
    expect(markdownAdfConverter.toMarkdown(description.content.slice(0, 2))).toBe(
      "**Requested by:** Ada Lovelace\n\ndo the thing",
    );
    expect(request).toHaveBeenCalledWith("GET", "/user", undefined, { accountId: "acct-7" });
    expect(ticket.warnings).toEqual([expect.stringContaining("Ada Lovelace")]);
  });

  it.each([
    ["a 403 about another field", refusal(403, "assignee")],
    ["another status about the reporter", refusal(500)],
    ["an error that is not from Jira", new Error("socket hang up")],
  ])("does not retry %s", async (_, error) => {
    installJira({ refuseWith: error });

    await expect(reporting().createTicket({ ...newTicket, reporter: "acct-7" })).rejects.toBe(error);
    expect(posts()).toHaveLength(1);
  });

  it("does not retry a reporter refusal when no reporter was sent", async () => {
    const error = refusal(400);
    installJira({ retryError: error });

    await expect(reporting().createTicket(newTicket)).rejects.toBe(error);
    expect(posts()).toHaveLength(1);
  });

  it("reports the second failure when the create without a reporter fails too", async () => {
    const error = new Error("still refused");
    installJira({ refuseWith: refusal(403), retryError: error });

    await expect(reporting().createTicket({ ...newTicket, reporter: "acct-7" })).rejects.toBe(error);
    expect(posts()).toHaveLength(2);
  });

  it.each([
    ["the lookup fails", () => Promise.reject(new Error("no browse permission"))],
    ["the lookup returns no name", () => Promise.resolve({ accountId: "acct-7" })],
  ])("names the account id when %s", async (_, user) => {
    installJira({ refuseWith: refusal(403), user });

    const ticket = await reporting().createTicket({ ...newTicket, reporter: "acct-7" });

    expect(JSON.stringify(posts()[1]?.["description"])).toContain(" acct-7");
    expect(ticket.warnings).toEqual([expect.stringContaining("acct-7")]);
  });

  type Create = (tracker: JiraTaskTracker) => Promise<{ warnings?: string[] | undefined }>;
  const newEntities: [string, Create][] = [
    ["an epic", (tracker: JiraTaskTracker) => tracker.createEpic({ title: "E", body: "b", labels: [], reporter: "acct-7" })],
    ["an idea", (tracker: JiraTaskTracker) => tracker.createInitiative({ title: "I", body: "b", reporter: "acct-7" })],
  ];

  it.each(newEntities)("creates %s without a refused reporter and warns", async (_, create) => {
    installJira({ refuseWith: refusal(403) });

    const created = await create(reporting());

    expect(posts()).toHaveLength(2);
    expect(posts()[1]).not.toHaveProperty("reporter");
    expect(JSON.stringify(posts()[1]?.["description"])).toContain("Ada Lovelace");
    expect(created.warnings).toEqual([expect.stringContaining("Ada Lovelace")]);
  });

  it.each<[string, Create]>([
    ["a ticket", (tracker) => tracker.createTicket({ ...newTicket, reporter: "acct-7" })],
    ...newEntities,
  ])("keeps the warning and the new id when reading %s back fails", async (_, create) => {
    installJira({ refuseWith: refusal(403), readBack: () => Promise.reject(new Error("read unavailable")) });

    await expect(create(reporting())).rejects.toMatchObject({
      name: "TaskTrackerPartialWriteError",
      id: "PROJ-9",
      warnings: [expect.stringContaining("Ada Lovelace")],
      message: expect.stringMatching(/^read unavailable\n.*Ada Lovelace/),
    });
  });
});
