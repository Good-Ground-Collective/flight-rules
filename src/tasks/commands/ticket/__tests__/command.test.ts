import { describe, it, expect, vi, beforeEach } from "vitest";
import { CommanderError } from "commander";
import type { Comment, TaskTracker, Ticket } from "../../../task-tracker/task-tracker.js";
import { layeredBody } from "../../../body-validation/__tests__/valid-bodies.js";
import { createTicketCommand } from "../command.js";

vi.mock("node:fs", () => ({
  existsSync: vi.fn(() => true),
  readFileSync: vi.fn(),
  realpathSync: vi.fn((path: string) => path),
  statSync: vi.fn(() => ({ isFile: () => true })),
}));

import { readFileSync } from "node:fs";

const mockTicket: Ticket = {
  id: "7",
  size: "ticket",
  status: "open",
  labels: ["ticket"],
  title: "Fix login",
  body: "Details",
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

const makeTracker = (): TaskTracker => ({
  createEpic: vi.fn(),
  getEpic: vi.fn(),
  getEpicProgress: vi.fn(),
  getTicketStatus: vi.fn(),
  getTicketFormatSignals: vi.fn().mockResolvedValue({ issueType: "Story", metadata: {} }),
  createTicket: vi.fn().mockResolvedValue(mockTicket),
  getTicket: vi.fn().mockResolvedValue(mockTicket),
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
  updateEpicDescription: vi.fn(),
  updateTicketDescription: vi.fn().mockResolvedValue(mockTicket),
  updateInitiativeDescription: vi.fn(),
  createTechnicalDesign: vi.fn(),
  updateTechnicalDesign: vi.fn(),
  createInitiative: vi.fn(),
  getInitiative: vi.fn(),
  linkEpicToInitiative: vi.fn(),
  getTechnicalDesign: vi.fn(),
  addComment: vi.fn(),
  addTechnicalDesignComment: vi.fn(),
  assertTechnicalDesignAttachments: vi.fn(),
  addTechnicalDesignAttachment: vi.fn(),
  addAttachment: vi.fn(),
  getUsers: vi.fn(),
  ping: vi.fn(),
});

const run = (tracker: TaskTracker, args: string[]) =>
  createTicketCommand(() => tracker)
    .exitOverride()
    .parseAsync(args, { from: "user" });

describe("ticket command", () => {
  beforeEach(() => vi.clearAllMocks());

  it('passes --reporter through "create"', async () => {
    const tracker = makeTracker();
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["create", "--title", "T", "--body", layeredBody("B"), "--reporter", "acct-7"]);
    expect(tracker.createTicket).toHaveBeenCalledWith(expect.objectContaining({ reporter: "acct-7" }));
  });

  it('calls createTicket and prints JSON for "create"', async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["create", "--title", "Fix login", "--body", layeredBody("Details"), "--epic-id", "42"]);
    expect(tracker.createTicket).toHaveBeenCalledWith({
      title: "Fix login",
      body: layeredBody("Details"),
      epicId: "42",
      labels: [],
    });
    expect(output).toHaveBeenCalledWith(JSON.stringify(mockTicket) + "\n");
    output.mockRestore();
  });

  it("passes assignee when provided", async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, [
      "create",
      "--title",
      "T",
      "--body",
      layeredBody("B"),
      "--epic-id",
      "1",
      "--assignee",
      "alice",
    ]);
    expect(tracker.createTicket).toHaveBeenCalledWith({
      title: "T",
      body: layeredBody("B"),
      epicId: "1",
      labels: [],
      assignee: "alice",
    });
    output.mockRestore();
  });

  it('passes --kind bug through "create" and validates the body as a bug report', async () => {
    const tracker = makeTracker();
    await expect(
      run(tracker, ["create", "--title", "T", "--body", layeredBody("B"), "--kind", "bug"]),
    ).rejects.toThrow(/bug-report format/);
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it('passes --repository through "create"', async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["create", "--title", "T", "--body", layeredBody("B"), "--repository", "acme/widget"]);
    output.mockRestore();
    expect(tracker.createTicket).toHaveBeenCalledWith(
      expect.objectContaining({ repository: "acme/widget" }),
    );
  });

  it('rejects a malformed --repository on "create" before writing', async () => {
    const tracker = makeTracker();
    await expect(
      run(tracker, ["create", "--title", "T", "--body", layeredBody("B"), "--repository", "widget"]),
    ).rejects.toThrow(/expected .*owner\/repo/);
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it('sets the repository with "edit --repository" and no body', async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["edit", "7", "--repository", "acme/widget"]);
    output.mockRestore();
    expect(tracker.updateTicketMetadata).toHaveBeenCalledWith("7", { repository: "acme/widget" });
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
  });

  it('passes --sandbox through "create" as metadata', async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["create", "--title", "T", "--body", layeredBody("B"), "--sandbox", "host"]);
    output.mockRestore();
    expect(tracker.createTicket).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: { sandbox: "host" } }),
    );
  });

  it('sets the sandbox with "edit --sandbox" and no body', async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["edit", "7", "--sandbox", "container"]);
    output.mockRestore();
    expect(tracker.updateTicketMetadata).toHaveBeenCalledWith("7", { sandbox: "container" });
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
  });

  it.each([
    ["create", "--title", "T", "--body", layeredBody("B")],
    ["edit", "7"],
  ])('rejects an unknown --sandbox on "%s"', async (...args) => {
    const tracker = makeTracker();
    await expect(run(tracker, [...args, "--sandbox", "vm"])).rejects.toThrow(/Allowed choices are host, container/);
    expect(tracker.createTicket).not.toHaveBeenCalled();
    expect(tracker.updateTicketMetadata).not.toHaveBeenCalled();
  });

  it('rejects a malformed --repository on "edit" before writing', async () => {
    const tracker = makeTracker();
    await expect(run(tracker, ["edit", "7", "--repository", "widget"])).rejects.toThrow(
      /expected .*owner\/repo/,
    );
    expect(tracker.updateTicketMetadata).not.toHaveBeenCalled();
  });

  it("rejects a --kind outside bug and story", async () => {
    const tracker = makeTracker();
    await expect(
      run(tracker, ["create", "--title", "T", "--body", layeredBody("B"), "--kind", "epic"]),
    ).rejects.toThrow(/Allowed choices are bug, story/);
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it('rejects "create" when the body references a machine-local path, before calling the tracker', async () => {
    const tracker = makeTracker();
    await expect(
      run(tracker, ["create", "--title", "T", "--body", "Decisions: ~/planning/decisions.md"]),
    ).rejects.toThrow("references files on this machine");
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it('accepts a machine-local path on "create" with --allow-local-paths', async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, [
      "create",
      "--title",
      "T",
      "--body",
      layeredBody("Fix the ~/.zshrc parser"),
      "--allow-local-paths",
    ]);
    expect(tracker.createTicket).toHaveBeenCalledWith({
      title: "T",
      body: layeredBody("Fix the ~/.zshrc parser"),
      labels: [],
    });
    output.mockRestore();
  });

  it('rejects "edit" when the body references a machine-local path', async () => {
    const tracker = makeTracker();
    await expect(
      run(tracker, ["edit", "7", "--body", layeredBody("See /Users/dev/specs/x.md")]),
    ).rejects.toThrow("references files on this machine");
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
  });

  it('rejects "create" when neither --body nor --body-file is given', async () => {
    const tracker = makeTracker();
    await expect(run(tracker, ["create", "--title", "T", "--epic-id", "5"])).rejects.toThrow(
      "one of --body or --body-file",
    );
    expect(tracker.createTicket).not.toHaveBeenCalled();
  });

  it('calls updateTicketDescription and prints JSON for "edit"', async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["edit", "7", "--body", layeredBody("Rewritten body")]);
    expect(tracker.updateTicketDescription).toHaveBeenCalledWith("7", { body: layeredBody("Rewritten body") });
    expect(output).toHaveBeenCalledWith(JSON.stringify(mockTicket) + "\n");
    output.mockRestore();
  });

  it('passes --title and comma-split --labels through "edit"', async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["edit", "7", "--body", layeredBody("B"), "--title", "New Title", "--labels", "bug,ui"]);
    expect(tracker.updateTicketDescription).toHaveBeenCalledWith("7", {
      body: layeredBody("B"),
      title: "New Title",
      labels: ["bug", "ui"],
    });
    output.mockRestore();
  });

  it('rejects "edit" when none of --body, --body-file, --repository or --sandbox is given', async () => {
    const tracker = makeTracker();
    await expect(run(tracker, ["edit", "7"])).rejects.toThrow("one of --body, --body-file, --repository or --sandbox");
    expect(tracker.updateTicketDescription).not.toHaveBeenCalled();
  });

  it("uploads each --attach before the edit write and rewrites the body", async () => {
    const tracker = makeTracker();
    const calls: string[] = [];
    vi.mocked(tracker.addAttachment).mockImplementation(async (_id: string, path: string) => {
      calls.push("attach");
      return { id: "1", filename: path.split("/").pop() ?? path, mimeType: "image/png" };
    });
    vi.mocked(tracker.updateTicketDescription).mockImplementation(async () => {
      calls.push("edit");
      return mockTicket;
    });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, [
      "edit",
      "7",
      "--body",
      `${layeredBody("Shot")}\n![shot](./before.png)`,
      "--attach",
      "./before.png",
    ]);
    expect(calls).toEqual(["attach", "edit"]);
    expect(tracker.updateTicketDescription).toHaveBeenCalledWith("7", {
      body: `${layeredBody("Shot")}\n![shot](attachment:before.png)`,
    });
    output.mockRestore();
  });

  it('calls getTicket and prints JSON for "get"', async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["get", "7"]);
    expect(tracker.getTicket).toHaveBeenCalledWith("7");
    output.mockRestore();
  });

  it('extracts a single section as JSON for "get --section"', async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.getTicket).mockResolvedValue({
      ...mockTicket,
      body: "## Acceptance Criteria\n\n- [ ] ship it\n- [x] done\n",
    });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["get", "7", "--section", "acceptance-criteria"]);
    expect(output).toHaveBeenCalledWith(
      JSON.stringify({
        id: "7",
        section: "acceptance-criteria",
        format: "layered-body",
        markdown: "- [ ] ship it\n- [x] done",
        items: [
          { text: "ship it", done: false },
          { text: "done", done: true },
        ],
      }) + "\n",
    );
    output.mockRestore();
  });

  it('returns fixed-when items and the bug-report format for "get --section fixed-when"', async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.getTicket).mockResolvedValue({
      ...mockTicket,
      issueType: "Bug",
      body: "## Symptom\n\nBroken.\n\n## Fixed When\n\n- [ ] it works\n- [x] test added\n",
    });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["get", "7", "--section", "fixed-when"]);
    expect(output).toHaveBeenCalledWith(
      JSON.stringify({
        id: "7",
        section: "fixed-when",
        format: "bug-report",
        markdown: "- [ ] it works\n- [x] test added",
        items: [
          { text: "it works", done: false },
          { text: "test added", done: true },
        ],
      }) + "\n",
    );
    output.mockRestore();
  });

  // Regression for the placeholder-issueType integration bug: an untyped GitHub
  // issue reaches the command with issueType 'Issue' (what the GitHub adapter
  // yields for `issue.type?.name ?? 'Issue'`) and no metadata.kind. Before the
  // fix the detector treated 'Issue' as an authoritative non-bug type, forced
  // layered-body, and `get --section fixed-when` returned markdown:null/items:[]
  // — silently hiding the bug's verification requirements.
  it('treats a GitHub-untyped ticket (issueType "Issue") with a Symptom body as a bug-report for "get --section fixed-when"', async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.getTicket).mockResolvedValue({
      ...mockTicket,
      issueType: "Issue",
      metadata: {},
      body: "## Symptom\n\nCrashes on save.\n\n## Fixed When\n\n- [ ] no crash\n- [x] regression test added\n",
    });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["get", "7", "--section", "fixed-when"]);
    expect(output).toHaveBeenCalledWith(
      JSON.stringify({
        id: "7",
        section: "fixed-when",
        format: "bug-report",
        markdown: "- [ ] no crash\n- [x] regression test added",
        items: [
          { text: "no crash", done: false },
          { text: "regression test added", done: true },
        ],
      }) + "\n",
    );
    output.mockRestore();
  });

  it("returns markdown null and empty items for acceptance-criteria on a bug-report body", async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.getTicket).mockResolvedValue({
      ...mockTicket,
      issueType: "Bug",
      body: "## Symptom\n\nBroken.\n\n## Fixed When\n\n- [ ] it works\n",
    });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["get", "7", "--section", "acceptance-criteria"]);
    expect(output).toHaveBeenCalledWith(
      JSON.stringify({
        id: "7",
        section: "acceptance-criteria",
        format: "bug-report",
        markdown: null,
        items: [],
      }) + "\n",
    );
    output.mockRestore();
  });

  it("detects a Jira Bug with no metadata and no recognizable headings as bug-report", async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.getTicket).mockResolvedValue({
      ...mockTicket,
      issueType: "Bug",
      metadata: {},
      body: "Plain description with no level-2 headings at all.\n",
    });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["get", "7", "--section", "symptom"]);
    expect(output).toHaveBeenCalledWith(
      JSON.stringify({
        id: "7",
        section: "symptom",
        format: "bug-report",
        markdown: null,
      }) + "\n",
    );
    output.mockRestore();
  });

  it('lets metadata.kind override a contradictory heading for "get --section"', async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.getTicket).mockResolvedValue({
      ...mockTicket,
      issueType: "Bug",
      metadata: { kind: "story" },
      body: "## Symptom\n\nLooks like a bug body.\n",
    });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["get", "7", "--section", "acceptance-criteria"]);
    expect(output).toHaveBeenCalledWith(
      JSON.stringify({
        id: "7",
        section: "acceptance-criteria",
        format: "layered-body",
        markdown: null,
        items: [],
      }) + "\n",
    );
    output.mockRestore();
  });

  it('returns a ticket whose body has no recognised sections with bodyValidation.ok false, without throwing', async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.getTicket).mockResolvedValue({ ...mockTicket, body: "Plain prose from before the formats.\n" });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["get", "7"]);
    const printed = JSON.parse(String(output.mock.calls.at(-1)?.[0]));
    expect(printed).toMatchObject({ id: "7", body: "Plain prose from before the formats.\n" });
    expect(printed.bodyValidation).toEqual({
      format: "layered-body",
      ok: false,
      problems: [
        { section: "problemStatement", message: expect.any(String) },
        { section: "solution", message: expect.any(String) },
        { section: "acceptanceCriteria", message: expect.any(String) },
      ],
    });
    output.mockRestore();
  });

  it("reports a bug-typed ticket against the bug report format on read", async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.getTicket).mockResolvedValue({ ...mockTicket, issueType: "Bug", body: "Plain prose.\n" });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["get", "7"]);
    const printed = JSON.parse(String(output.mock.calls.at(-1)?.[0]));
    expect(printed.bodyValidation).toMatchObject({ format: "bug-report", ok: false });
    output.mockRestore();
  });

  it('passes --skip-body-validation through on "create"', async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await expect(run(tracker, ["create", "--title", "T", "--body", "Prose only"])).rejects.toThrow(
      "acceptanceCriteria",
    );
    expect(tracker.createTicket).not.toHaveBeenCalled();
    await run(tracker, ["create", "--title", "T", "--body", "Prose only", "--skip-body-validation"]);
    expect(tracker.createTicket).toHaveBeenCalledOnce();
    output.mockRestore();
  });

  it('rejects "get --section" with an unknown section name listing every valid slug', async () => {
    const tracker = makeTracker();
    await expect(run(tracker, ["get", "7", "--section", "bogus"])).rejects.toThrow(
      /unknown section/,
    );
    await expect(run(tracker, ["get", "7", "--section", "bogus"])).rejects.toThrow(
      /reproduction-notes/,
    );
  });

  it("creates a standalone ticket when --epic-id is omitted", async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["create", "--title", "T", "--body", layeredBody("B")]);
    expect(tracker.createTicket).toHaveBeenCalledWith({
      title: "T",
      body: layeredBody("B"),
      labels: [],
    });
    expect(vi.mocked(tracker.createTicket).mock.calls[0]?.[0]).not.toHaveProperty("epicId");
    expect(output).toHaveBeenCalledWith(JSON.stringify(mockTicket) + "\n");
    output.mockRestore();
  });

  describe('"block" epic boundary', () => {
    const parents = (tracker: TaskTracker, epics: Record<string, string | null>) =>
      vi
        .mocked(tracker.getTicketEpicId)
        .mockImplementation(async (id: string) => epics[id] ?? null);

    it("links two tickets in the same epic without a reason", async () => {
      const tracker = makeTracker();
      parents(tracker, { "7": "40", "3": "40" });
      const errors = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

      await run(tracker, ["block", "7", "--by", "3"]);

      expect(tracker.getTicketEpicId).toHaveBeenCalledWith("7");
      expect(tracker.getTicketEpicId).toHaveBeenCalledWith("3");
      expect(tracker.blockTicket).toHaveBeenCalledWith("7", "3");
      expect(tracker.addComment).not.toHaveBeenCalled();
      expect(tracker.updateTicketMetadata).not.toHaveBeenCalled();
      expect(errors).not.toHaveBeenCalled();
      errors.mockRestore();
    });

    it("refuses a cross-epic link without --cross-epic-reason", async () => {
      const tracker = makeTracker();
      parents(tracker, { "7": "40", "3": "50" });

      await expect(run(tracker, ["block", "7", "--by", "3"])).rejects.toThrow(
        /refusing to block #7 \(epic #40\) on #3 \(epic #50\).*--cross-epic-reason/,
      );

      expect(tracker.blockTicket).not.toHaveBeenCalled();
      expect(tracker.addComment).not.toHaveBeenCalled();
    });

    it("links across epics with a reason and records it on the dependent ticket", async () => {
      const tracker = makeTracker();
      parents(tracker, { "7": "40", "3": "50" });
      vi.mocked(tracker.getTicket).mockResolvedValue({
        ...mockTicket,
        metadata: { crossEpicReasons: { "9": "older" } },
      });

      await run(tracker, [
        "block",
        "7",
        "--by",
        "3",
        "--cross-epic-reason",
        "  the API contract ships\n in epic 50 ",
      ]);

      expect(tracker.blockTicket).toHaveBeenCalledWith("7", "3");
      expect(tracker.addComment).toHaveBeenCalledWith(
        "7",
        "Cross-epic dependency: blocked by #3 (epic #50), while this ticket is in epic #40. Reason: the API contract ships in epic 50",
      );
      expect(tracker.updateTicketMetadata).toHaveBeenCalledWith("7", {
        crossEpicReasons: { "9": "older", "3": "the API contract ships in epic 50" },
      });
      expect(vi.mocked(tracker.blockTicket).mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(tracker.addComment).mock.invocationCallOrder[0] ?? 0,
      );
    });

    it("does not repeat the comment when the same reason is already recorded", async () => {
      const tracker = makeTracker();
      parents(tracker, { "7": "40", "3": "50" });
      vi.mocked(tracker.getTicket).mockResolvedValue({
        ...mockTicket,
        metadata: { crossEpicReasons: { "3": "why" } },
      });

      await run(tracker, ["block", "7", "--by", "3", "--cross-epic-reason", "why"]);

      expect(tracker.blockTicket).toHaveBeenCalledWith("7", "3");
      expect(tracker.addComment).not.toHaveBeenCalled();
      expect(tracker.updateTicketMetadata).not.toHaveBeenCalled();
    });

    it("rejects an empty --cross-epic-reason before linking", async () => {
      const tracker = makeTracker();
      parents(tracker, { "7": "40", "3": "50" });

      await expect(
        run(tracker, ["block", "7", "--by", "3", "--cross-epic-reason", "  "]),
      ).rejects.toThrow(/one-line justification/);
      expect(tracker.blockTicket).not.toHaveBeenCalled();
    });

    it("does not record a reason passed for a same-epic link", async () => {
      const tracker = makeTracker();
      parents(tracker, { "7": "40", "3": "40" });

      await run(tracker, ["block", "7", "--by", "3", "--cross-epic-reason", "not needed"]);

      expect(tracker.blockTicket).toHaveBeenCalledWith("7", "3");
      expect(tracker.addComment).not.toHaveBeenCalled();
    });

    it("warns and links when a ticket has no parent epic", async () => {
      const tracker = makeTracker();
      parents(tracker, { "7": "40", "3": null });
      const errors = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

      await run(tracker, ["block", "7", "--by", "3"]);

      expect(tracker.blockTicket).toHaveBeenCalledWith("7", "3");
      expect(errors).toHaveBeenCalledWith(
        "warning: #3 has no parent epic; the epic-boundary check was skipped\n",
      );
      errors.mockRestore();
    });

    it("warns and links when a parent epic lookup fails", async () => {
      const tracker = makeTracker();
      vi.mocked(tracker.getTicketEpicId).mockImplementation(async (id: string) => {
        if (id === "PROJ-7") throw new Error("Jira said 503");
        return "PROJ-1";
      });
      const errors = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

      await run(tracker, ["block", "PROJ-7", "--by", "PROJ-3"]);

      expect(tracker.blockTicket).toHaveBeenCalledWith("PROJ-7", "PROJ-3");
      expect(errors).toHaveBeenCalledWith(
        "warning: could not resolve the parent epic of PROJ-7 (Jira said 503); the epic-boundary check was skipped\n",
      );
      errors.mockRestore();
    });
  });

  it('calls unblockTicket for "unblock"', async () => {
    const tracker = makeTracker();
    await run(tracker, ["unblock", "7", "--by", "3"]);
    expect(tracker.unblockTicket).toHaveBeenCalledWith("7", "3");
  });

  it('calls transitionTicket and prints JSON for "status"', async () => {
    const tracker = makeTracker();
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["status", "7", "--to", "In Review"]);
    expect(tracker.transitionTicket).toHaveBeenCalledWith("7", "In Review");
    expect(output).toHaveBeenCalledWith(JSON.stringify({ id: "7", status: "In Review" }) + "\n");
    output.mockRestore();
  });

  it('prints the failed result for "advance" and still exits with an error', async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.getTicketStatus).mockResolvedValue("To Do");
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await expect(run(tracker, ["advance", "7", "--event", "started"])).rejects.toThrow("inProgressStatus is not configured");
    const printed = JSON.parse(String(output.mock.calls[0]?.[0])) as Record<string, unknown>;
    expect(printed).toMatchObject({ id: "7", event: "started", outcome: "failed", reason: "inProgressStatus is not configured" });
    expect(tracker.transitionTicket).not.toHaveBeenCalled();
    output.mockRestore();
  });

  it('rejects "status" when --to is missing', async () => {
    const tracker = makeTracker();
    const errOutput = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    await expect(run(tracker, ["status", "7"])).rejects.toThrow(CommanderError);
    expect(tracker.transitionTicket).not.toHaveBeenCalled();
    errOutput.mockRestore();
  });

  it('rejects "block" when --by is missing', async () => {
    const tracker = makeTracker();
    const errOutput = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    await expect(run(tracker, ["block", "7"])).rejects.toThrow(CommanderError);
    expect(tracker.blockTicket).not.toHaveBeenCalled();
    errOutput.mockRestore();
  });
});

describe("ticket transitions command", () => {
  it("prints the reachable statuses for the ticket", async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.listTransitions).mockResolvedValue(["In Progress", "Done"]);
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await createTicketCommand(() => tracker).parseAsync(["transitions", "KAN-35"], {
      from: "user",
    });
    expect(tracker.listTransitions).toHaveBeenCalledWith("KAN-35");
    expect(write).toHaveBeenCalledWith(
      JSON.stringify({ id: "KAN-35", transitions: ["In Progress", "Done"] }) + "\n",
    );
    write.mockRestore();
  });

  it("prints an empty list rather than failing", async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.listTransitions).mockResolvedValue([]);
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await createTicketCommand(() => tracker).parseAsync(["transitions", "7"], { from: "user" });
    expect(write).toHaveBeenCalledWith(JSON.stringify({ id: "7", transitions: [] }) + "\n");
    write.mockRestore();
  });
});

describe("ticket comment command", () => {
  beforeEach(() => vi.clearAllMocks());

  const mockComment: Comment = {
    id: "c1",
    body: "hello",
    author: "alice",
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };

  it("calls addComment with the inline --body and prints the comment JSON", async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.addComment).mockResolvedValue(mockComment);
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["comment", "PROJ-1", "--body", "hello"]);
    expect(tracker.addComment).toHaveBeenCalledWith("PROJ-1", "hello");
    expect(output).toHaveBeenCalledWith(JSON.stringify(mockComment) + "\n");
    expect(vi.mocked(readFileSync)).not.toHaveBeenCalled();
    output.mockRestore();
  });

  it("reads --body-file and posts its contents", async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.addComment).mockResolvedValue(mockComment);
    vi.mocked(readFileSync).mockReturnValue("from file");
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["comment", "PROJ-1", "--body-file", "/tmp/c.md"]);
    expect(vi.mocked(readFileSync)).toHaveBeenCalledWith("/tmp/c.md", "utf8");
    expect(tracker.addComment).toHaveBeenCalledWith("PROJ-1", "from file");
    output.mockRestore();
  });

  it("prefers --body-file over --body when both are given", async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.addComment).mockResolvedValue(mockComment);
    vi.mocked(readFileSync).mockReturnValue("from file");
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["comment", "PROJ-1", "--body", "inline", "--body-file", "/tmp/c.md"]);
    expect(tracker.addComment).toHaveBeenCalledWith("PROJ-1", "from file");
    output.mockRestore();
  });

  it("rejects when neither --body nor --body-file is given", async () => {
    const tracker = makeTracker();
    await expect(run(tracker, ["comment", "PROJ-1"])).rejects.toThrow(
      "one of --body or --body-file",
    );
    expect(tracker.addComment).not.toHaveBeenCalled();
  });

  it("uploads each --attach before addComment and posts the rewritten body", async () => {
    const tracker = makeTracker();
    const calls: string[] = [];
    vi.mocked(tracker.addAttachment).mockImplementation(async (_id: string, path: string) => {
      calls.push("attach");
      return { id: "1", filename: path.split("/").pop() ?? path, mimeType: "image/png" };
    });
    vi.mocked(tracker.addComment).mockImplementation(async () => {
      calls.push("comment");
      return mockComment;
    });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, [
      "comment",
      "PROJ-1",
      "--body",
      "![Login](./before.png)",
      "--attach",
      "./before.png#Before",
      "--attach",
      "./after.png",
    ]);
    expect(calls).toEqual(["attach", "attach", "comment"]);
    expect(tracker.addComment).toHaveBeenCalledWith(
      "PROJ-1",
      "![Login](attachment:before.png)\n\n![after.png](attachment:after.png)",
    );
    output.mockRestore();
  });

  it("does not upload anything when no --attach is given", async () => {
    const tracker = makeTracker();
    vi.mocked(tracker.addComment).mockResolvedValue(mockComment);
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    await run(tracker, ["comment", "PROJ-1", "--body", "plain"]);
    expect(tracker.addAttachment).not.toHaveBeenCalled();
    expect(tracker.addComment).toHaveBeenCalledWith("PROJ-1", "plain");
    output.mockRestore();
  });
});

describe("ticket label command", () => {
  beforeEach(() => vi.clearAllMocks());

  it("removes before adding and prints the applied labels as JSON", async () => {
    const tracker = makeTracker();
    const calls: string[] = [];
    vi.mocked(tracker.removeLabel).mockImplementation(async () => {
      calls.push("remove");
    });
    vi.mocked(tracker.addLabel).mockImplementation(async () => {
      calls.push("add");
    });
    const output = vi.spyOn(process.stdout, "write").mockImplementation(() => true);

    await run(tracker, ["label", "PROJ-1", "--add", "A", "--remove", "B"]);

    expect(tracker.removeLabel).toHaveBeenCalledWith("PROJ-1", "B");
    expect(tracker.addLabel).toHaveBeenCalledWith("PROJ-1", "A");
    expect(calls).toEqual(["remove", "add"]);
    expect(output).toHaveBeenCalledWith(
      JSON.stringify({ id: "PROJ-1", added: ["A"], removed: ["B"] }) + "\n",
    );
    output.mockRestore();
  });

  it("rejects when neither --add nor --remove is given", async () => {
    const tracker = makeTracker();

    await expect(run(tracker, ["label", "PROJ-1"])).rejects.toThrow(
      /--add.*--remove|--remove.*--add/,
    );
    expect(tracker.addLabel).not.toHaveBeenCalled();
    expect(tracker.removeLabel).not.toHaveBeenCalled();
  });
});
