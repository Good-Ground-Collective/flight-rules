import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Command } from "commander";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEpicCommand } from "../../tasks/commands/epic/command.js";
import { createInitiativeCommand } from "../../tasks/commands/initiative/command.js";
import { createTddCommand } from "../../tasks/commands/tdd/command.js";
import { createTicketCommand } from "../../tasks/commands/ticket/command.js";
import type { TaskTracker } from "../../tasks/task-tracker/task-tracker.js";
import { TaskTrackerPartialWriteError } from "../../tasks/task-tracker/task-tracker.js";
import { BodyMetadataService } from "../../tasks/body-metadata/body-metadata.js";
import { bugReportBody, layeredBody } from "../../tasks/body-validation/__tests__/valid-bodies.js";
import { LaunchOperationAccessPolicy } from "../operation-registry.js";
import { DefaultTrackerEntityOperations } from "../tracker-entity-operations.js";

const epic = {
  id: "EPIC-1",
  size: "epic" as const,
  status: "open",
  labels: ["epic"],
  title: "A portable epic",
  body: "Epic body",
  childIssues: [],
  comments: [],
  metadata: {},
  updatedAt: "2026-01-01T00:00:00Z",
};
const initiative = {
  id: "INIT-1",
  size: "initiative" as const,
  title: "Initiative",
  body: "Initiative body",
  epics: [],
  metadata: {},
};
const ticket = {
  id: "TICKET-1",
  size: "ticket" as const,
  status: "open",
  labels: ["feature"],
  title: "Ticket",
  body: "Ticket body",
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
};
const tdd = {
  id: "TDD-1",
  epicId: "EPIC-1",
  body: "Design body",
  comments: [],
  attachments: [],
  metadata: {},
  updatedAt: "2026-01-01T00:00:00Z",
};

const tddComment = {
  id: "C-1",
  body: "Looks good",
  author: "alice",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const temporaryRoots: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const root of temporaryRoots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const makeRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "tracker-entity-"));
  temporaryRoots.push(root);
  return root;
};

const makeTracker = (): TaskTracker =>
  ({
    createEpic: vi.fn().mockResolvedValue(epic),
    getEpic: vi.fn().mockResolvedValue(epic),
    getEpicProgress: vi.fn().mockResolvedValue(epic),
    getTicketStatus: vi.fn(),
    getTicketFormatSignals: vi.fn().mockResolvedValue({ issueType: "Story", metadata: {} }),
    createTicket: vi.fn().mockResolvedValue(ticket),
    getTicket: vi.fn().mockResolvedValue(ticket),
    linkTicketToEpic: vi.fn(),
    getTicketEpicId: vi.fn().mockResolvedValue(null),
    blockTicket: vi.fn(),
    unblockTicket: vi.fn(),
    transitionTicket: vi.fn(),
    closeEpic: vi.fn(),
    listTransitions: vi.fn().mockResolvedValue([]),
    addLabel: vi.fn(),
    removeLabel: vi.fn(),
    updateEpicMetadata: vi.fn(),
    updateTicketMetadata: vi.fn(),
    updateTddMetadata: vi.fn(),
    updateInitiativeMetadata: vi.fn(),
    updateEpicDescription: vi.fn().mockResolvedValue(epic),
    updateTicketDescription: vi.fn().mockResolvedValue(ticket),
    updateInitiativeDescription: vi.fn().mockResolvedValue(initiative),
    createInitiative: vi.fn().mockResolvedValue(initiative),
    getInitiative: vi.fn().mockResolvedValue(initiative),
    linkEpicToInitiative: vi.fn(),
    createTechnicalDesign: vi.fn().mockResolvedValue(tdd),
    updateTechnicalDesign: vi.fn().mockResolvedValue(tdd),
    getTechnicalDesign: vi.fn().mockResolvedValue(tdd),
    addComment: vi.fn(),
    addTechnicalDesignComment: vi.fn().mockResolvedValue(tddComment),
    assertTechnicalDesignAttachments: vi.fn(),
    addTechnicalDesignAttachment: vi.fn(),
    addAttachment: vi
      .fn()
      .mockResolvedValue({ id: "ATT-1", filename: "proof.png", mimeType: "image/png" }),
    getUsers: vi.fn().mockResolvedValue([]),
    ping: vi.fn(),
  }) as TaskTracker;

const createProgram = (
  registry: ReturnType<DefaultTrackerEntityOperations["registry"]>,
  tracker: TaskTracker,
) => {
  const program = new Command("flight-rules");
  program.exitOverride();
  program.addCommand(
    createEpicCommand(
      () => tracker,
      () => ({
        createPullRequest: vi.fn(),
        commentOnPullRequest: vi.fn(),
        editPullRequest: vi.fn(),
        listOpenPullRequestsForTickets: vi.fn().mockResolvedValue([]),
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
      }),
      () => ({ inReviewStatus: "In Review" }),
      registry,
    ),
  );
  program.addCommand(
    createInitiativeCommand(
      () => tracker,
      () => ({
        createPullRequest: vi.fn(),
        commentOnPullRequest: vi.fn(),
        editPullRequest: vi.fn(),
        listOpenPullRequestsForTickets: vi.fn().mockResolvedValue([]),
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
      }),
      () => ({ inReviewStatus: "In Review" }),
      registry,
    ),
  );
  program.addCommand(createTicketCommand(() => tracker, registry));
  program.addCommand(createTddCommand(() => tracker, registry));
  return program;
};

describe("tracker entity operations", () => {
  it.each([
    {
      id: "epic-create",
      input: { title: "A portable epic", body: layeredBody("Epic body"), labels: [" epic ", "epic", " "] },
      args: [
        "epic",
        "create",
        "--title",
        "A portable epic",
        "--body",
        layeredBody("Epic body"),
        "--labels",
        " epic ,epic, ",
      ],
      result: epic,
    },
    {
      id: "epic-edit",
      input: { id: "EPIC-1", body: layeredBody("Revised epic"), title: "Renamed" },
      args: ["epic", "edit", "EPIC-1", "--body", layeredBody("Revised epic"), "--title", "Renamed"],
      result: epic,
    },
    {
      id: "epic-link-initiative",
      input: { epicId: "EPIC-1", initiativeId: "INIT-1" },
      args: ["epic", "link-initiative", "EPIC-1", "--initiative", "INIT-1"],
      result: { epicId: "EPIC-1", initiativeId: "INIT-1" },
    },
    {
      id: "initiative-create",
      input: { title: "Initiative", body: layeredBody("Initiative body") },
      args: ["initiative", "create", "--title", "Initiative", "--body", layeredBody("Initiative body")],
      result: initiative,
    },
    {
      id: "initiative-edit",
      input: { id: "INIT-1", body: layeredBody("Updated initiative"), title: "Updated" },
      args: ["initiative", "edit", "INIT-1", "--body", layeredBody("Updated initiative"), "--title", "Updated"],
      result: initiative,
    },
    {
      id: "ticket-create",
      input: {
        title: "Ticket",
        body: layeredBody("Ticket body"),
        epicId: "EPIC-1",
        labels: [" bug ", "feature"],
        assignee: "alice",
      },
      args: [
        "ticket",
        "create",
        "--title",
        "Ticket",
        "--body",
        layeredBody("Ticket body"),
        "--epic-id",
        "EPIC-1",
        "--labels",
        " bug ,feature",
        "--assignee",
        "alice",
      ],
      result: ticket,
    },
    {
      id: "ticket-edit",
      input: { id: "TICKET-1", body: layeredBody("Edited ticket") },
      args: ["ticket", "edit", "TICKET-1", "--body", layeredBody("Edited ticket")],
      result: ticket,
    },
    {
      id: "tdd-create",
      input: { title: "Design", body: "Design body", epicId: "EPIC-1" },
      args: ["tdd", "create", "--title", "Design", "--body", "Design body", "--epic-id", "EPIC-1"],
      result: tdd,
    },
    {
      id: "tdd-comment",
      input: { id: "TDD-1", body: "Looks good" },
      args: ["tdd", "comment", "TDD-1", "--body", "Looks good"],
      result: tddComment,
    },
  ])(
    "serves $id through its shared handler and Commander route",
    async ({ id, input, args, result }) => {
      const root = makeRoot();
      const tracker = makeTracker();
      const writes = new DefaultTrackerEntityOperations({ getTracker: () => tracker, cwd: root });
      const registry = writes.registry(
        new LaunchOperationAccessPolicy({
          allowedEffects: ["read", "write", "network", "process"],
        }),
      );
      const operation = await registry.invoke(id, input);
      expect(operation).toEqual({ status: "success", data: result });
      if (operation.status !== "success") throw new Error("Expected a successful entity operation");

      const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
      await createProgram(registry, tracker).parseAsync(args, { from: "user" });
      if (id === "epic-link-initiative") {
        expect(output).not.toHaveBeenCalled();
      } else {
        expect(JSON.parse(String(output.mock.calls.at(-1)?.[0]))).toEqual(operation.data);
      }
    },
  );

  it("denies writes before resolving the tracker and defaults to read-only access", async () => {
    const getTracker = vi.fn(() => makeTracker());
    const registry = new DefaultTrackerEntityOperations({ getTracker, cwd: makeRoot() }).registry();

    await expect(
      registry.invoke("ticket-create", { title: "T", body: "B" }),
    ).resolves.toMatchObject({
      status: "error",
      error: { name: "OperationAccessDeniedError" },
    });
    expect(getTracker).not.toHaveBeenCalled();
  });

  it("rejects nonportable bodies before tracker mutation unless the caller declares local-path intent", async () => {
    const tracker = makeTracker();
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: makeRoot(),
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(
      registry.invoke("ticket-create", { title: "T", body: "See ~/planning/notes.md" }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringContaining("references files on this machine") },
    });
    expect(tracker.createTicket).not.toHaveBeenCalled();
    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: "The local file is the subject: ~/planning/notes.md",
        allowLocalPaths: true,
        trustedRoots: ["/"],
      }),
    ).rejects.toThrow(/Unrecognized key/);
  });

  it("checks attachment realpaths under launch roots before upload", async () => {
    const root = makeRoot();
    const outside = makeRoot();
    const realAttachment = join(outside, "secret.png");
    const escape = join(root, "escape.png");
    writeFileSync(realAttachment, "image");
    symlinkSync(realAttachment, escape);
    const tracker = makeTracker();
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: root,
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(
      registry.invoke("ticket-edit", {
        id: "TICKET-1",
        body: layeredBody("No attachment marker yet"),
        attach: [escape],
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringContaining("outside trusted roots") },
    });
    expect(tracker.addAttachment).not.toHaveBeenCalled();
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
  });

  it("rewrites an absolute trusted attachment reference before checking body portability", async () => {
    const root = makeRoot();
    const image = join(root, "proof.png");
    writeFileSync(image, "image");
    const tracker = makeTracker();
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: root,
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(
      registry.invoke("ticket-edit", {
        id: "TICKET-1",
        body: `${layeredBody("Proof")}\n![proof](${image})`,
        attach: [image],
      }),
    ).resolves.toMatchObject({ status: "success" });
    expect(tracker.addAttachment).toHaveBeenCalledOnce();
    expect(tracker.updateTicketDescription).toHaveBeenCalledWith("TICKET-1", {
      body: `${layeredBody("Proof")}\n![proof](attachment:proof.png)`,
    });
  });

  it("rejects unrelated local body paths before uploading a trusted attachment", async () => {
    const root = makeRoot();
    const image = join(root, "proof.png");
    writeFileSync(image, "image");
    const tracker = makeTracker();
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: root,
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(
      registry.invoke("ticket-edit", {
        id: "TICKET-1",
        body: layeredBody("Unrelated context: /Users/alice/private/notes.md"),
        attach: [image],
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringContaining("references files on this machine") },
    });
    expect(tracker.addAttachment).not.toHaveBeenCalled();
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
  });

  it("does not treat a different absolute file with the same basename as an attachment", async () => {
    const root = makeRoot();
    const attachment = join(root, "proof.png");
    writeFileSync(attachment, "image");
    const unrelated = "/Users/alice/private/proof.png";
    const tracker = makeTracker();
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: root,
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(
      registry.invoke("ticket-edit", {
        id: "TICKET-1",
        body: `${layeredBody("Proof")}\n![proof](${unrelated})`,
        attach: [attachment],
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringContaining("references files on this machine") },
    });
    expect(tracker.addAttachment).not.toHaveBeenCalled();
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
  });

  it("returns uploaded attachment identity when the later ticket edit fails without retrying", async () => {
    const root = makeRoot();
    const image = join(root, "proof.png");
    writeFileSync(image, "image");
    const tracker = makeTracker();
    vi.mocked(tracker.updateTicketDescription).mockRejectedValueOnce(
      new Error("tracker write failed"),
    );
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: root,
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(
      registry.invoke("ticket-edit", { id: "TICKET-1", body: layeredBody("Evidence"), attach: [image] }),
    ).resolves.toEqual({
      status: "partial",
      data: {
        id: "TICKET-1",
        attachments: [{ id: "ATT-1", filename: "proof.png", mimeType: "image/png" }],
        body: `${layeredBody("Evidence")}\n\n![proof.png](attachment:proof.png)`,
      },
      error: { name: "Error", message: "tracker write failed" },
    });
    expect(tracker.addAttachment).toHaveBeenCalledOnce();
    expect(tracker.updateTicketDescription).toHaveBeenCalledOnce();
  });

  it("returns a created ticket identity when its parent link fails", async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.createTicket).mockRejectedValueOnce(
      new TaskTrackerPartialWriteError({
        id: "TICKET-901",
        cause: new Error("Parent link unavailable"),
      }),
    );
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: makeRoot(),
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(
      registry.invoke("ticket-create", {
        title: "Created once",
        body: layeredBody("Portable body"),
        epicId: "EPIC-77",
      }),
    ).resolves.toEqual({
      status: "partial",
      data: { id: "TICKET-901", title: "Created once" },
      error: { name: "TaskTrackerPartialWriteError", message: "Parent link unavailable" },
    });
    expect(tracker.createTicket).toHaveBeenCalledOnce();
  });

  it.each([
    { id: "ticket-create", write: "createTicket" },
    { id: "epic-create", write: "createEpic" },
    { id: "initiative-create", write: "createInitiative" },
  ] as const)("passes the reporter to $id and keeps its warnings on a partial result", async ({ id, write }) => {
    const tracker = makeTracker();
    vi.mocked(tracker[write]).mockRejectedValueOnce(
      new TaskTrackerPartialWriteError({ id: "NEW-1", cause: new Error("read failed"), warnings: ["not applied"] }),
    );
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: makeRoot(),
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(
      registry.invoke(id, { title: "T", body: layeredBody("Body"), reporter: "acct-7" }),
    ).resolves.toMatchObject({
      status: "partial",
      data: { id: "NEW-1", warnings: ["not applied"] },
      error: { message: "read failed\nnot applied" },
    });
    expect(tracker[write]).toHaveBeenCalledWith(expect.objectContaining({ reporter: "acct-7" }));
  });

  it.each([
    {
      id: "epic-create",
      setup: (tracker: TaskTracker) =>
        vi
          .mocked(tracker.createEpic)
          .mockRejectedValueOnce(
            new TaskTrackerPartialWriteError({ id: "EPIC-901", cause: new Error("read failed") }),
          ),
      input: { title: "Created epic", body: layeredBody("Body") },
      data: { id: "EPIC-901", title: "Created epic", body: layeredBody("Body") },
    },
    {
      id: "epic-edit",
      setup: (tracker: TaskTracker) =>
        vi
          .mocked(tracker.updateEpicDescription)
          .mockRejectedValueOnce(
            new TaskTrackerPartialWriteError({ id: "EPIC-1", cause: new Error("read failed") }),
          ),
      input: { id: "EPIC-1", body: layeredBody("Edited epic") },
      data: { id: "EPIC-1", body: layeredBody("Edited epic") },
    },
    {
      id: "initiative-create",
      setup: (tracker: TaskTracker) =>
        vi
          .mocked(tracker.createInitiative)
          .mockRejectedValueOnce(
            new TaskTrackerPartialWriteError({ id: "INIT-901", cause: new Error("read failed") }),
          ),
      input: { title: "Created initiative", body: layeredBody("Body") },
      data: { id: "INIT-901", title: "Created initiative", body: layeredBody("Body") },
    },
    {
      id: "initiative-edit",
      setup: (tracker: TaskTracker) =>
        vi
          .mocked(tracker.updateInitiativeDescription)
          .mockRejectedValueOnce(
            new TaskTrackerPartialWriteError({ id: "INIT-1", cause: new Error("read failed") }),
          ),
      input: { id: "INIT-1", body: layeredBody("Edited initiative") },
      data: { id: "INIT-1", body: layeredBody("Edited initiative") },
    },
    {
      id: "ticket-edit",
      setup: (tracker: TaskTracker) =>
        vi
          .mocked(tracker.updateTicketDescription)
          .mockRejectedValueOnce(
            new TaskTrackerPartialWriteError({ id: "TICKET-1", cause: new Error("read failed") }),
          ),
      input: { id: "TICKET-1", body: layeredBody("Edited ticket") },
      data: { id: "TICKET-1", attachments: [], body: layeredBody("Edited ticket") },
    },
    {
      id: "tdd-edit",
      setup: (tracker: TaskTracker) =>
        vi
          .mocked(tracker.updateTechnicalDesign)
          .mockRejectedValueOnce(
            new TaskTrackerPartialWriteError({ id: "TDD-1", cause: new Error("read failed") }),
          ),
      input: { id: "TDD-1", title: "New title", body: "Edited design" },
      data: { id: "TDD-1", title: "New title", body: "Edited design" },
    },
    {
      id: "tdd-create",
      setup: (tracker: TaskTracker) =>
        vi.mocked(tracker.createTechnicalDesign).mockRejectedValueOnce(
          new TaskTrackerPartialWriteError({
            id: "TDD-901",
            cause: new Error("metadata write failed"),
          }),
        ),
      input: { title: "Created design", body: "Body", epicId: "EPIC-1" },
      data: { id: "TDD-901", epicId: "EPIC-1", body: "Body" },
    },
  ])("preserves identity for a partial $id operation", async ({ id, setup, input, data }) => {
    const tracker = makeTracker();
    setup(tracker);
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: makeRoot(),
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(registry.invoke(id, input)).resolves.toEqual({
      status: "partial",
      data,
      error: { name: "TaskTrackerPartialWriteError", message: expect.any(String) },
    });
  });

  it("returns identities from earlier uploads when a later attachment upload fails", async () => {
    const root = makeRoot();
    const first = join(root, "first.png");
    const second = join(root, "second.png");
    writeFileSync(first, "image");
    writeFileSync(second, "image");
    const tracker = makeTracker();
    vi.mocked(tracker.addAttachment)
      .mockResolvedValueOnce({ id: "ATT-1", filename: "first.png", mimeType: "image/png" })
      .mockRejectedValueOnce(new Error("upload failed"));
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: root,
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(
      registry.invoke("ticket-edit", {
        id: "TICKET-1",
        body: layeredBody("Evidence"),
        attach: [first, second],
      }),
    ).resolves.toEqual({
      status: "partial",
      data: {
        id: "TICKET-1",
        attachments: [{ id: "ATT-1", filename: "first.png", mimeType: "image/png" }],
        body: layeredBody("Evidence"),
      },
      error: { name: "Error", message: "upload failed" },
    });
    expect(tracker.addAttachment).toHaveBeenCalledTimes(2);
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
  });

  it("rejects attachment and label-only invalid inputs before handler invocation", async () => {
    const tracker = makeTracker();
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: makeRoot(),
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(
      registry.invoke("epic-create", { title: "E", body: "B", labels: [1] }),
    ).rejects.toMatchObject({
      name: "OperationInputError",
    });
    expect(tracker.createEpic).not.toHaveBeenCalled();
  });

  it.each(["", "   "])("rejects an empty tdd edit title %j before tracker mutation", async (title) => {
    const tracker = makeTracker();
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: makeRoot(),
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));

    await expect(registry.invoke("tdd-edit", { id: "TDD-1", title })).rejects.toMatchObject({
      name: "OperationInputError",
    });
    expect(tracker.updateTechnicalDesign).not.toHaveBeenCalled();
  });

  describe("tdd attachments", () => {
    const attachmentOf = (filename: string) => ({
      id: "A-1",
      filename,
      mimeType: "image/png",
      mediaUuid: "media-1",
    });
    const setup = () => {
      const root = makeRoot();
      const image = join(root, "diagram.png");
      writeFileSync(image, "image");
      const tracker = makeTracker();
      vi.mocked(tracker.addTechnicalDesignAttachment).mockResolvedValue(
        attachmentOf("diagram.png"),
      );
      const registry = new DefaultTrackerEntityOperations({
        getTracker: () => tracker,
        cwd: root,
      }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));
      return { tracker, registry, image };
    };

    it("creates the page, uploads, then rewrites the body with the attachment reference", async () => {
      const { tracker, registry, image } = setup();
      vi.mocked(tracker.createTechnicalDesign).mockResolvedValue({ ...tdd, id: "TDD-9" });

      const result = await registry.invoke("tdd-create", {
        title: "Design",
        body: "See ![flow](./diagram.png)",
        epicId: "EPIC-1",
        attach: [`${image}#Flow`],
      });

      expect(result.status).toBe("success");
      expect(tracker.createTechnicalDesign).toHaveBeenCalledOnce();
      expect(tracker.addTechnicalDesignAttachment).toHaveBeenCalledWith("TDD-9", expect.stringMatching(/diagram\.png$/));
      expect(tracker.updateTechnicalDesign).toHaveBeenCalledWith(
        "TDD-9",
        { body: "See ![flow](attachment:diagram.png)" },
        { uploaded: [expect.objectContaining(attachmentOf("diagram.png"))] },
      );
    });

    it("reports a partial create when the upload fails after the page exists", async () => {
      const { tracker, registry, image } = setup();
      vi.mocked(tracker.createTechnicalDesign).mockResolvedValue({ ...tdd, id: "TDD-9" });
      vi.mocked(tracker.addTechnicalDesignAttachment).mockRejectedValue(new Error("upload boom"));

      const result = await registry.invoke("tdd-create", {
        title: "Design",
        body: "Body",
        epicId: "EPIC-1",
        attach: [image],
      });

      expect(result).toMatchObject({
        status: "partial",
        data: { id: "TDD-9", epicId: "EPIC-1" },
        error: { message: "upload boom" },
      });
      expect(tracker.updateTechnicalDesign).not.toHaveBeenCalled();
    });

    it("reports a partial create when the body rewrite fails", async () => {
      const { tracker, registry, image } = setup();
      vi.mocked(tracker.createTechnicalDesign).mockResolvedValue({ ...tdd, id: "TDD-9" });
      vi.mocked(tracker.updateTechnicalDesign).mockRejectedValue(new Error("rewrite boom"));

      const result = await registry.invoke("tdd-create", {
        title: "Design",
        body: "Body",
        epicId: "EPIC-1",
        attach: [image],
      });

      expect(result).toMatchObject({
        status: "partial",
        data: { id: "TDD-9" },
        error: { message: "rewrite boom" },
      });
    });

    it("fails before any write when the tracker cannot attach to a design", async () => {
      const { tracker, registry, image } = setup();
      vi.mocked(tracker.assertTechnicalDesignAttachments).mockImplementation(() => {
        throw new Error("The GitHub tracker does not support attaching files to a technical design");
      });

      const result = await registry.invoke("tdd-create", {
        title: "Design",
        body: "Body",
        epicId: "EPIC-1",
        attach: [image],
      });

      expect(result).toMatchObject({
        status: "error",
        error: { message: expect.stringContaining("does not support attaching files") },
      });
      expect(tracker.createTechnicalDesign).not.toHaveBeenCalled();
      expect(tracker.addTechnicalDesignAttachment).not.toHaveBeenCalled();
    });

    it("uploads on edit and writes the rewritten body", async () => {
      const { tracker, registry, image } = setup();

      await registry.invoke("tdd-edit", {
        id: "TDD-1",
        body: "![flow](diagram.png)",
        attach: [image],
      });

      expect(tracker.addTechnicalDesignAttachment).toHaveBeenCalledWith("TDD-1", expect.stringMatching(/diagram\.png$/));
      expect(tracker.updateTechnicalDesign).toHaveBeenCalledWith(
        "TDD-1",
        { body: "![flow](attachment:diagram.png)" },
        { uploaded: [expect.objectContaining(attachmentOf("diagram.png"))] },
      );
    });

    it("reports a partial edit when the body update fails after an upload", async () => {
      const { tracker, registry, image } = setup();
      vi.mocked(tracker.updateTechnicalDesign).mockRejectedValue(new Error("409 version conflict"));

      const result = await registry.invoke("tdd-edit", {
        id: "TDD-1",
        body: "![flow](diagram.png)",
        attach: [image],
      });

      expect(result).toMatchObject({
        status: "partial",
        data: { id: "TDD-1", body: "![flow](attachment:diagram.png)" },
        error: { name: "Error", message: "409 version conflict" },
      });
      expect(tracker.addTechnicalDesignAttachment).toHaveBeenCalledOnce();
    });

    it("requires a body to edit with --attach and rejects files outside trusted roots", async () => {
      const { tracker, registry, image } = setup();
      await expect(
        registry.invoke("tdd-edit", { id: "TDD-1", title: "T", attach: [image] }),
      ).resolves.toMatchObject({
        status: "error",
        error: { message: expect.stringContaining("needs a new body") },
      });

      const outside = join(makeRoot(), "x.png");
      writeFileSync(outside, "image");
      await expect(
        registry.invoke("tdd-edit", { id: "TDD-1", body: "B", attach: [outside] }),
      ).resolves.toMatchObject({ status: "error" });
      expect(tracker.addTechnicalDesignAttachment).not.toHaveBeenCalled();
    });
  });
});

describe("tracker entity body validation", () => {
  const offFormat = "Just a paragraph with no sections.";
  const writer = () => {
    const tracker = makeTracker();
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: makeRoot(),
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));
    return { tracker, registry };
  };

  it("rejects a ticket create missing Acceptance Criteria before any tracker call, naming the section", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: "## Problem Statement\n\nA.\n\n## Solution\n\nB.\n",
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringContaining("acceptanceCriteria") },
    });
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it("creates the same ticket when skipBodyValidation is set", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", { title: "T", body: offFormat, skipBodyValidation: true }),
    ).resolves.toMatchObject({ status: "success" });
    expect(tracker.createTicket).toHaveBeenCalledOnce();
  });

  it("validates a ticket whose metadata kind is bug as a bug report", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: layeredBody("Looks fine as a story"),
        metadata: { kind: "bug" },
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringMatching(/bug-report format[\s\S]*symptom/) },
    });
    expect(tracker.createTicket).not.toHaveBeenCalled();
    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: bugReportBody("It crashes"),
        metadata: { kind: "bug" },
      }),
    ).resolves.toMatchObject({ status: "success" });
  });

  it("validates an edit of a Bug-typed ticket as a bug report even without a Symptom heading", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.getTicketFormatSignals).mockResolvedValue({ issueType: "Bug", metadata: {} });

    await expect(
      registry.invoke("ticket-edit", { id: "TICKET-1", body: layeredBody("Looks fine as a story") }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringMatching(/bug-report format[\s\S]*symptom/) },
    });
    expect(tracker.getTicketFormatSignals).toHaveBeenCalledWith("TICKET-1");
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
  });

  it("validates an edit as the format the ticket's mapping declares for a Bug Report type with no metadata", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.getTicketFormatSignals).mockResolvedValue({
      issueType: "Bug Report",
      metadata: {},
      bodyFormat: "bug-report",
    });

    await expect(
      registry.invoke("ticket-edit", { id: "TICKET-1", body: layeredBody("Looks fine as a story") }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringMatching(/bug-report format[\s\S]*symptom/) },
    });
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();

    await expect(
      registry.invoke("ticket-edit", { id: "TICKET-1", body: bugReportBody("It crashes") }),
    ).resolves.toMatchObject({ status: "success" });
  });

  it("validates a new ticket as the format the project's mapping declares", async () => {
    const { tracker, registry } = writer();
    tracker.getNewTicketBodyFormat = vi.fn().mockResolvedValue("bug-report");

    await expect(
      registry.invoke("ticket-create", { title: "T", body: layeredBody("Looks fine as a story") }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringMatching(/bug-report format[\s\S]*symptom/) },
    });
    expect(tracker.createTicket).not.toHaveBeenCalled();

    await expect(
      registry.invoke("ticket-create", { title: "T", body: bugReportBody("It crashes") }),
    ).resolves.toMatchObject({ status: "success" });
  });

  it("accepts a bug-report body on edit when the stored type is not Bug", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.getTicketFormatSignals).mockResolvedValue({ issueType: "Story", metadata: {} });

    await expect(
      registry.invoke("ticket-edit", { id: "TICKET-1", body: bugReportBody("It crashes") }),
    ).resolves.toMatchObject({ status: "success" });
    expect(tracker.updateTicketDescription).toHaveBeenCalled();
  });

  it("creates a ticket opening with a Symptom heading as a bug without an explicit kind", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", { title: "T", body: bugReportBody("It crashes") }),
    ).resolves.toMatchObject({ status: "success" });
    expect(tracker.createTicket).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "bug", metadata: { kind: "bug" } }),
    );
  });

  it("passes metadata kind bug to the tracker as the ticket kind", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: bugReportBody("It crashes"),
        metadata: { kind: "bug" },
      }),
    ).resolves.toMatchObject({ status: "success" });
    expect(tracker.createTicket).toHaveBeenCalledWith(expect.objectContaining({ kind: "bug" }));
  });

  it("validates a body whose LLM Context kind is bug as a bug report without an explicit kind", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: new BodyMetadataService().splice(layeredBody("x"), { kind: "bug" }),
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringMatching(/bug-report format[\s\S]*symptom/) },
    });
    expect(tracker.createTicket).not.toHaveBeenCalled();
    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: new BodyMetadataService().splice(bugReportBody("It crashes"), { kind: "bug" }),
      }),
    ).resolves.toMatchObject({ status: "success" });
    expect(tracker.createTicket).toHaveBeenCalledWith(expect.objectContaining({ kind: "bug" }));
  });

  it("skips the format read on edit when skipBodyValidation is set", async () => {
    const { tracker, registry } = writer();

    await registry.invoke("ticket-edit", { id: "TICKET-1", body: offFormat, skipBodyValidation: true });

    expect(tracker.getTicketFormatSignals).not.toHaveBeenCalled();
  });

  it("validates ticket create with kind bug as a bug report and stores the kind", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", { title: "T", body: layeredBody("Looks fine"), kind: "bug" }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringMatching(/bug-report format[\s\S]*symptom/) },
    });
    expect(tracker.createTicket).not.toHaveBeenCalled();
    await expect(
      registry.invoke("ticket-create", { title: "T", body: bugReportBody("It crashes"), kind: "bug" }),
    ).resolves.toMatchObject({ status: "success" });
    expect(tracker.createTicket).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "bug", metadata: { kind: "bug" } }),
    );
  });

  it("rejects a kind that conflicts with metadata kind", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: bugReportBody("It crashes"),
        kind: "story",
        metadata: { kind: "bug" },
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { name: "TicketKindConflictError", message: expect.stringContaining("conflicts") },
    });
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it("marks a Symptom body with no kind as inferred, and an explicit kind as not", async () => {
    const { tracker, registry } = writer();

    await registry.invoke("ticket-create", { title: "T", body: bugReportBody("It crashes") });
    expect(tracker.createTicket).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "bug", kindInferred: true }),
    );
    await registry.invoke("ticket-create", {
      title: "T",
      body: bugReportBody("It crashes"),
      kind: "bug",
    });
    expect(tracker.createTicket).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ kindInferred: true }),
    );
  });

  it("rejects a metadata kind that conflicts with the body's LLM Context kind", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: new BodyMetadataService().splice(bugReportBody("x"), { kind: "bug" }),
        metadata: { kind: "story" },
      }),
    ).resolves.toMatchObject({ status: "error", error: { name: "TicketKindConflictError" } });
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it("accepts a metadata kind that matches the body's LLM Context kind", async () => {
    const { registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: new BodyMetadataService().splice(bugReportBody("x"), { kind: "bug" }),
        metadata: { kind: "bug" },
      }),
    ).resolves.toMatchObject({ status: "success" });
  });

  it("rejects a kind that conflicts with the body's LLM Context kind", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: new BodyMetadataService().splice(bugReportBody("It crashes"), { kind: "bug" }),
        kind: "story",
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { name: "TicketKindConflictError", message: expect.stringContaining("conflicts") },
    });
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it("accepts a kind that matches the body's LLM Context kind", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: new BodyMetadataService().splice(bugReportBody("It crashes"), { kind: "bug" }),
        kind: "bug",
      }),
    ).resolves.toMatchObject({ status: "success" });
    expect(tracker.createTicket).toHaveBeenCalled();
  });

  it("passes a repository on create to the tracker", async () => {
    const { tracker, registry } = writer();

    await registry.invoke("ticket-create", {
      title: "T",
      body: layeredBody("x"),
      repository: "acme/widget",
    });

    expect(tracker.createTicket).toHaveBeenCalledWith(
      expect.objectContaining({ repository: "acme/widget" }),
    );
  });

  it.each(["widget", "a/b/c", "acme/"])("rejects the malformed repository %s on create before writing", async (repository) => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", { title: "T", body: layeredBody("x"), repository }),
    ).rejects.toThrow(/expected .*owner\/repo/);
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it("rejects a malformed repository that arrives only in the body's LLM Context block", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: new BodyMetadataService().splice(layeredBody("x"), { repository: "widget" }),
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { name: "ZodError", message: expect.stringContaining('expected \\"owner/repo\\"') },
    });
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it("rejects a repository that conflicts with metadata repository", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: layeredBody("x"),
        repository: "acme/widget",
        metadata: { repository: "acme/other" },
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { name: "TicketRepositoryConflictError", message: expect.stringContaining("conflicts") },
    });
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it("rejects a repository that conflicts with the body's LLM Context repository", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: new BodyMetadataService().splice(layeredBody("x"), { repository: "acme/other" }),
        repository: "acme/widget",
      }),
    ).resolves.toMatchObject({ status: "error", error: { name: "TicketRepositoryConflictError" } });
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it("rejects a metadata repository that conflicts with the body's LLM Context repository", async () => {
    const { registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: new BodyMetadataService().splice(layeredBody("x"), { repository: "acme/other" }),
        metadata: { repository: "acme/widget" },
      }),
    ).resolves.toMatchObject({ status: "error", error: { name: "TicketRepositoryConflictError" } });
  });

  it("accepts a repository that matches the body's LLM Context repository", async () => {
    const { registry } = writer();

    await expect(
      registry.invoke("ticket-create", {
        title: "T",
        body: new BodyMetadataService().splice(layeredBody("x"), { repository: "acme/widget" }),
        repository: "acme/widget",
      }),
    ).resolves.toMatchObject({ status: "success" });
  });

  it("sets a repository on edit without a body", async () => {
    const { tracker, registry } = writer();
    const updated = { ...ticket, repository: "acme/widget" };
    vi.mocked(tracker.getTicket).mockResolvedValue(updated);

    await expect(
      registry.invoke("ticket-edit", { id: "TICKET-1", repository: "acme/widget" }),
    ).resolves.toEqual({ status: "success", data: updated });
    expect(tracker.updateTicketMetadata).toHaveBeenCalledWith("TICKET-1", { repository: "acme/widget" });
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
  });

  it("rejects an edit with neither a body nor a repository", async () => {
    const { tracker, registry } = writer();

    await expect(registry.invoke("ticket-edit", { id: "TICKET-1" })).resolves.toMatchObject({
      status: "error",
      error: { name: "TicketEditEmptyError", message: "one of body, repository or sandbox is required" },
    });
    expect(tracker.updateTicketMetadata).not.toHaveBeenCalled();
  });

  it("rejects a malformed repository on edit before writing", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-edit", {
        id: "TICKET-1",
        body: layeredBody("x"),
        repository: "not-a-slug",
      }),
    ).rejects.toThrow(/expected .*owner\/repo/);
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
    expect(tracker.updateTicketMetadata).not.toHaveBeenCalled();
  });

  it("writes the body then the repository when an edit gives both", async () => {
    const { tracker, registry } = writer();
    const order: string[] = [];
    vi.mocked(tracker.updateTicketDescription).mockImplementation(async () => {
      order.push("body");
      return ticket;
    });
    vi.mocked(tracker.updateTicketMetadata).mockImplementation(async () => {
      order.push("metadata");
    });

    await expect(
      registry.invoke("ticket-edit", {
        id: "TICKET-1",
        body: layeredBody("x"),
        repository: "acme/widget",
      }),
    ).resolves.toMatchObject({ status: "success" });
    expect(order).toEqual(["body", "metadata"]);
  });

  it("reports a partial write when the repository write fails after the body was written", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.updateTicketMetadata).mockRejectedValue(new Error("metadata write failed"));

    await expect(
      registry.invoke("ticket-edit", {
        id: "TICKET-1",
        body: layeredBody("x"),
        repository: "acme/widget",
      }),
    ).resolves.toMatchObject({
      status: "partial",
      data: { id: "TICKET-1", completedSteps: ["body-updated"] },
      error: { message: "metadata write failed" },
    });
  });

  it("rejects a malformed repository in the edited body's LLM Context block before writing", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-edit", {
        id: "TICKET-1",
        body: new BodyMetadataService().splice(layeredBody("x"), { repository: "widget" }),
      }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringContaining('expected \\"owner/repo\\"') },
    });
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
    expect(tracker.updateTicketMetadata).not.toHaveBeenCalled();
  });

  it("rejects an edit whose repository conflicts with the body's LLM Context repository", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("ticket-edit", {
        id: "TICKET-1",
        body: new BodyMetadataService().splice(layeredBody("x"), { repository: "acme/other" }),
        repository: "acme/widget",
      }),
    ).resolves.toMatchObject({ status: "error", error: { name: "TicketRepositoryConflictError" } });
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
    expect(tracker.updateTicketMetadata).not.toHaveBeenCalled();
  });

  it.each([{ title: "T" }, { labels: ["x"] }, { attach: ["a.png#cap"] }])(
    "rejects %o on a body-less edit",
    async (extra) => {
      const { tracker, registry } = writer();

      await expect(
        registry.invoke("ticket-edit", { id: "TICKET-1", repository: "acme/widget", ...extra }),
      ).resolves.toMatchObject({ status: "error", error: { name: "TicketEditEmptyError" } });
      expect(tracker.updateTicketMetadata).not.toHaveBeenCalled();
      expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
    },
  );

  it("reports the repository write as completed when the read-back fails after a body edit", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.getTicket).mockRejectedValue(new Error("read-back failed"));

    await expect(
      registry.invoke("ticket-edit", {
        id: "TICKET-1",
        body: layeredBody("x"),
        repository: "acme/widget",
      }),
    ).resolves.toMatchObject({
      status: "partial",
      data: { id: "TICKET-1", completedSteps: ["body-updated", "repository-updated"] },
      error: { message: "read-back failed" },
    });
  });

  it("reports the repository write as completed when the read-back fails on a body-less edit", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.getTicket).mockRejectedValue(new Error("read-back failed"));

    await expect(
      registry.invoke("ticket-edit", { id: "TICKET-1", repository: "acme/widget" }),
    ).resolves.toMatchObject({
      status: "partial",
      data: { id: "TICKET-1", completedSteps: ["repository-updated"] },
      error: { message: "read-back failed" },
    });
    expect(tracker.updateTicketMetadata).toHaveBeenCalled();
  });

  it("validates a ticket body that opens with a Symptom heading as a bug report on edit", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.getTicketFormatSignals).mockResolvedValue({ issueType: "Issue", metadata: {} });

    await expect(
      registry.invoke("ticket-edit", { id: "TICKET-1", body: "## Symptom\n\nIt crashes.\n" }),
    ).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringContaining("stepsToReproduce") },
    });
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
  });

  it.each([
    { id: "ticket-edit", input: { id: "TICKET-1" }, write: "updateTicketDescription" },
    { id: "epic-create", input: { title: "E" }, write: "createEpic" },
    { id: "epic-edit", input: { id: "EPIC-1" }, write: "updateEpicDescription" },
    { id: "initiative-create", input: { title: "I" }, write: "createInitiative" },
    { id: "initiative-edit", input: { id: "INIT-1" }, write: "updateInitiativeDescription" },
  ] as const)("rejects an off-format body on $id and accepts it with skipBodyValidation", async ({ id, input, write }) => {
    const { tracker, registry } = writer();

    await expect(registry.invoke(id, { ...input, body: offFormat })).resolves.toMatchObject({
      status: "error",
      error: { message: expect.stringContaining("problemStatement") },
    });
    expect(tracker[write]).not.toHaveBeenCalled();
    await expect(
      registry.invoke(id, { ...input, body: offFormat, skipBodyValidation: true }),
    ).resolves.toMatchObject({ status: "success" });
    expect(tracker[write]).toHaveBeenCalledOnce();
  });

  it("does not validate technical design bodies", async () => {
    const { tracker, registry } = writer();

    await expect(
      registry.invoke("tdd-create", { title: "D", body: offFormat, epicId: "EPIC-1" }),
    ).resolves.toMatchObject({ status: "success" });
    expect(tracker.createTechnicalDesign).toHaveBeenCalledOnce();
  });
});

describe("tracker entity sandbox mark", () => {
  const writer = () => {
    const tracker = makeTracker();
    const registry = new DefaultTrackerEntityOperations({
      getTracker: () => tracker,
      cwd: makeRoot(),
    }).registry(new LaunchOperationAccessPolicy({ allowedEffects: ["write", "network"] }));
    return { tracker, registry };
  };
  const body = layeredBody("Details");
  const marked = (sandbox: string, text = body) =>
    `${text}\n\n<details>\n<summary>LLM Context</summary>\n<!-- flight-rules:metadata -->\n\n\`\`\`yaml\nsandbox: ${sandbox}\n\`\`\`\n\n</details>`;

  it.each(["ticket", "epic", "initiative"] as const)("stores --sandbox as metadata on %s create", async (kind) => {
    const { tracker, registry } = writer();

    await registry.invoke(`${kind}-create`, { title: "T", body, sandbox: "host" });

    const create = { ticket: tracker.createTicket, epic: tracker.createEpic, initiative: tracker.createInitiative }[kind];
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ metadata: { sandbox: "host" } }));
  });

  it.each(["ticket-create", "epic-create", "initiative-create"])("%s refuses an unknown value in the body or metadata", async (id) => {
    const { tracker, registry } = writer();

    await expect(registry.invoke(id, { title: "T", body: marked("vm") })).resolves.toMatchObject({ status: "error" });
    await expect(registry.invoke(id, { title: "T", body, metadata: { sandbox: "vm" } })).rejects.toThrow(/sandbox/);
    expect(tracker.createTicket).not.toHaveBeenCalled();
    expect(tracker.createEpic).not.toHaveBeenCalled();
    expect(tracker.createInitiative).not.toHaveBeenCalled();
  });

  it.each([
    ["initiative-create", { title: "T", body: marked("container"), sandbox: "host" }],
    ["initiative-edit", { id: "7", body: marked("container"), sandbox: "host" }],
    ["ticket-create", { title: "T", body: marked("container"), sandbox: "host" }],
    ["ticket-create", { title: "T", body, metadata: { sandbox: "container" }, sandbox: "host" }],
    ["epic-create", { title: "T", body: marked("container"), sandbox: "host" }],
    ["ticket-edit", { id: "7", body: marked("container"), sandbox: "host" }],
    ["epic-edit", { id: "7", body: marked("container"), sandbox: "host" }],
  ])("%s refuses a disagreeing sandbox before writing", async (id, input) => {
    const { tracker, registry } = writer();

    await expect(registry.invoke(id, input)).resolves.toMatchObject({
      status: "error",
      error: { name: "SandboxConflictError" },
    });
    for (const write of [tracker.createTicket, tracker.createEpic, tracker.createInitiative, tracker.updateTicketDescription, tracker.updateEpicDescription, tracker.updateInitiativeDescription]) {
      expect(write).not.toHaveBeenCalled();
    }
  });

  it.each(["ticket-edit", "epic-edit"])("%s accepts a body that still holds an unknown value", async (id) => {
    const { tracker, registry } = writer();

    await expect(registry.invoke(id, { id: "7", body: marked("vm") })).resolves.toMatchObject({ status: "success" });
    expect(tracker.updateTicketMetadata).not.toHaveBeenCalled();
    expect(tracker.updateEpicMetadata).not.toHaveBeenCalled();
  });

  it("edits only the metadata of an epic for a sandbox-only edit", async () => {
    const { tracker, registry } = writer();

    await expect(registry.invoke("epic-edit", { id: "7", sandbox: "host" })).resolves.toMatchObject({ status: "success" });
    expect(tracker.updateEpicMetadata).toHaveBeenCalledWith("7", { sandbox: "host" });
    expect(tracker.updateEpicDescription).not.toHaveBeenCalled();
  });

  it.each([{ id: "7" }, { id: "7", sandbox: "host", title: "New" }])("refuses the epic edit %j", async (input) => {
    const { tracker, registry } = writer();

    await expect(registry.invoke("epic-edit", input)).resolves.toMatchObject({
      status: "error",
      error: { name: "EpicEditEmptyError" },
    });
    expect(tracker.updateEpicMetadata).not.toHaveBeenCalled();
  });

  it("writes repository and sandbox together and names both when the read back fails", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.getTicket).mockRejectedValue(new Error("read failed"));

    const result = await registry.invoke("ticket-edit", { id: "7", body, repository: "acme/widget", sandbox: "host" });

    expect(tracker.updateTicketMetadata).toHaveBeenCalledWith("7", { repository: "acme/widget", sandbox: "host" });
    expect(result).toMatchObject({
      status: "partial",
      data: { completedSteps: ["body-updated", "repository-updated", "sandbox-updated"] },
    });
  });

  it("reports that the epic body landed when the sandbox write fails", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.updateEpicMetadata).mockRejectedValue(new Error("write failed"));

    await expect(registry.invoke("epic-edit", { id: "7", body, sandbox: "host" })).resolves.toMatchObject({
      status: "partial",
      data: { id: "7", body, completedSteps: ["body-updated"] },
      error: { message: "write failed" },
    });
  });

  it.each([
    ["ticket-edit", "updateTicketDescription"],
    ["epic-edit", "updateEpicDescription"],
  ] as const)("%s says only the body landed when its read back fails", async (id, write) => {
    const { tracker, registry } = writer();
    vi.mocked(tracker[write]).mockRejectedValue(new TaskTrackerPartialWriteError({ id: "7", cause: new Error("read") }));

    await expect(registry.invoke(id, { id: "7", body, sandbox: "host" })).resolves.toMatchObject({
      status: "partial",
      data: { completedSteps: ["body-updated"] },
    });
  });

  it("edits only the metadata of an initiative for a sandbox-only edit", async () => {
    const { tracker, registry } = writer();

    await expect(registry.invoke("initiative-edit", { id: "7", sandbox: "host" })).resolves.toMatchObject({ status: "success" });
    expect(tracker.updateInitiativeMetadata).toHaveBeenCalledWith("7", { sandbox: "host" });
    expect(tracker.updateInitiativeDescription).not.toHaveBeenCalled();
  });

  it.each([
    [{ id: "7" }, "one of body or sandbox is required"],
    [{ id: "7", title: "New" }, "one of body or sandbox is required"],
    [{ id: "7", sandbox: "host", title: "New" }, "title requires a body"],
  ])("refuses the initiative edit %j", async (input, message) => {
    const { tracker, registry } = writer();

    await expect(registry.invoke("initiative-edit", input)).resolves.toMatchObject({
      status: "error",
      error: { name: "InitiativeEditEmptyError", message },
    });
    expect(tracker.updateInitiativeMetadata).not.toHaveBeenCalled();
    expect(tracker.updateInitiativeDescription).not.toHaveBeenCalled();
  });

  it("writes the initiative body, then the sandbox, then reads it back", async () => {
    const { tracker, registry } = writer();

    await expect(registry.invoke("initiative-edit", { id: "7", body, sandbox: "host" })).resolves.toMatchObject({ status: "success" });
    expect(tracker.updateInitiativeDescription).toHaveBeenCalledWith("7", { body });
    expect(tracker.updateInitiativeMetadata).toHaveBeenCalledWith("7", { sandbox: "host" });
    expect(tracker.getInitiative).toHaveBeenCalledWith("7");
  });

  it("reports that the initiative body landed when the sandbox write fails", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.updateInitiativeMetadata).mockRejectedValue(new Error("write failed"));

    await expect(registry.invoke("initiative-edit", { id: "7", body, sandbox: "host" })).resolves.toMatchObject({
      status: "partial",
      data: { id: "7", body, completedSteps: ["body-updated"] },
      error: { message: "write failed" },
    });
  });

  it("reports only the body when the description read back fails", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.updateInitiativeDescription).mockRejectedValue(new TaskTrackerPartialWriteError({ id: "7", cause: new Error("read") }));

    await expect(registry.invoke("initiative-edit", { id: "7", body, sandbox: "host" })).resolves.toMatchObject({
      status: "partial",
      data: { completedSteps: ["body-updated"] },
    });
    expect(tracker.updateInitiativeMetadata).not.toHaveBeenCalled();
  });

  it.each([
    [{ id: "7", body, sandbox: "host" }, ["body-updated", "sandbox-updated"]],
    [{ id: "7", sandbox: "host" }, ["sandbox-updated"]],
  ])("names the landed steps when the initiative read back fails for %#", async (input, completedSteps) => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.getInitiative).mockRejectedValue(new Error("read failed"));

    await expect(registry.invoke("initiative-edit", input)).resolves.toMatchObject({
      status: "partial",
      data: { id: "7", completedSteps },
    });
  });

  it("reports the created initiative when its README write fails", async () => {
    const { tracker, registry } = writer();
    vi.mocked(tracker.createInitiative).mockRejectedValue(new TaskTrackerPartialWriteError({ id: "7", cause: new Error("denied") }));

    await expect(registry.invoke("initiative-create", { title: "T", body, sandbox: "host" })).resolves.toMatchObject({
      status: "partial",
      data: { id: "7", title: "T", body },
      error: { message: "denied" },
    });
  });
});
