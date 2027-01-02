import { mkdtempSync, chmodSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vi } from "vitest";
import { QaInstructionsFinder } from "../../qa-instructions/qa-instructions.js";
import type { TaskTracker } from "../../task-tracker/task-tracker.js";

export const config = {
  tracker: "github",
  repo: "acme/repo",
  defaultLabels: [],
  rfcStorage: "local",
} as const;
const directories: string[] = [];

/** A new temporary directory, which removeDirectories deletes. */
export function directory(): string {
  const path = realpathSync(mkdtempSync(join(tmpdir(), "fr-preflight-")));
  directories.push(path);
  return path;
}

export function removeDirectories(): void {
  for (const path of directories.splice(0)) {
    chmodSync(path, 0o755);
    rmSync(path, { recursive: true, force: true });
  }
}

/** Readiness inputs for a GitHub repository whose tracker answers every ping. */
export function inputs() {
  const tracker: TaskTracker = {
    createEpic: vi.fn<TaskTracker["createEpic"]>(),
    getEpic: vi.fn<TaskTracker["getEpic"]>(),
    getEpicProgress: vi.fn<TaskTracker["getEpicProgress"]>(),
    getTicketStatus: vi.fn(),
    getTicketFormatSignals: vi.fn(),
    createTicket: vi.fn<TaskTracker["createTicket"]>(),
    getTicket: vi.fn<TaskTracker["getTicket"]>(),
    linkTicketToEpic: vi.fn<TaskTracker["linkTicketToEpic"]>(),
    getTicketEpicId: vi.fn<TaskTracker["getTicketEpicId"]>(),
    blockTicket: vi.fn<TaskTracker["blockTicket"]>(),
    unblockTicket: vi.fn<TaskTracker["unblockTicket"]>(),
    transitionTicket: vi.fn<TaskTracker["transitionTicket"]>(),
    closeEpic: vi.fn<TaskTracker["closeEpic"]>(),
    listTransitions: vi.fn<TaskTracker["listTransitions"]>(),
    addLabel: vi.fn<TaskTracker["addLabel"]>(),
    removeLabel: vi.fn<TaskTracker["removeLabel"]>(),
    updateEpicMetadata: vi.fn<TaskTracker["updateEpicMetadata"]>(),
    updateTicketMetadata: vi.fn<TaskTracker["updateTicketMetadata"]>(),
    updateTddMetadata: vi.fn<TaskTracker["updateTddMetadata"]>(),
    updateInitiativeMetadata: vi.fn<TaskTracker["updateInitiativeMetadata"]>(),
    updateEpicDescription: vi.fn<TaskTracker["updateEpicDescription"]>(),
    updateTicketDescription: vi.fn<TaskTracker["updateTicketDescription"]>(),
    updateInitiativeDescription: vi.fn<TaskTracker["updateInitiativeDescription"]>(),
    createInitiative: vi.fn<TaskTracker["createInitiative"]>(),
    getInitiative: vi.fn<TaskTracker["getInitiative"]>(),
    linkEpicToInitiative: vi.fn<TaskTracker["linkEpicToInitiative"]>(),
    createTechnicalDesign: vi.fn<TaskTracker["createTechnicalDesign"]>(),
    updateTechnicalDesign: vi.fn<TaskTracker["updateTechnicalDesign"]>(),
    getTechnicalDesign: vi.fn<TaskTracker["getTechnicalDesign"]>(),
    addComment: vi.fn<TaskTracker["addComment"]>(),
    addTechnicalDesignComment: vi.fn<TaskTracker["addTechnicalDesignComment"]>(),
    assertTechnicalDesignAttachments: vi.fn<TaskTracker["assertTechnicalDesignAttachments"]>(),
    addTechnicalDesignAttachment: vi.fn<TaskTracker["addTechnicalDesignAttachment"]>(),
    addAttachment: vi.fn<TaskTracker["addAttachment"]>(),
    getUsers: vi.fn<TaskTracker["getUsers"]>(),
    ping: vi.fn<TaskTracker["ping"]>().mockResolvedValue(undefined),
  };
  return {
    config: () => ({ ...config, defaultLabels: [] }),
    configPath: () => "/nonexistent/config.md",
    tracker: () => tracker,
    probe: { probe: vi.fn().mockResolvedValue([]) },
    finder: new QaInstructionsFinder(),
  };
}
