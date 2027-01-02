import { ToolGroupSchema, type ToolGroup } from "./operation.schema.js";

export interface ToolGroupOperations {
  subject: string;
  reads: readonly string[];
  nonDestructiveWrites: readonly string[];
  destructiveWrites: readonly string[];
}

/**
 * The operations each tool group offers. A write is destructive when it edits,
 * closes, removes or merges what is already there.
 */
export const toolGroupOperations: Readonly<Record<ToolGroup, ToolGroupOperations>> = {
  tracker: {
    subject:
      "tickets, epics, initiatives, technical designs, users and mission status in the repository's tracker",
    reads: [
      "ticket-get",
      "ticket-transitions",
      "users-get",
      "tdd-get",
      "epic-get",
      "epic-plan",
      "epic-review-plan",
      "initiative-get",
      "initiative-plan",
      "initiative-review-plan",
      "mission-status",
    ],
    nonDestructiveWrites: [
      "ticket-create",
      "ticket-block",
      "ticket-comment",
      "tdd-create",
      "tdd-comment",
      "epic-create",
      "epic-link-initiative",
      "initiative-create",
    ],
    destructiveWrites: [
      "ticket-edit",
      "ticket-unblock",
      "ticket-status",
      "ticket-advance",
      "ticket-label",
      "tdd-edit",
      "epic-edit",
      "epic-close",
      "initiative-edit",
    ],
  },
  pr: {
    subject: "pull requests on GitHub",
    reads: ["pr-list", "pr-threads", "pr-merge-status"],
    nonDestructiveWrites: [
      "pr-create",
      "pr-comment",
      "pr-thread-reply",
      "pr-request-review",
      "pr-rerun-review",
    ],
    destructiveWrites: ["pr-edit", "pr-thread-resolve", "pr-update-branch", "pr-merge"],
  },
};

export interface ToolGroupCatalog {
  operationIds(groups: readonly ToolGroup[]): ReadonlySet<string>;
  isDestructive(operationId: string): boolean;
  subjects(groups: readonly ToolGroup[]): string[];
}

/** Answers what the tool groups hold and which operations can overwrite or remove work. */
export class StaticToolGroupCatalog implements ToolGroupCatalog {
  operationIds(groups: readonly ToolGroup[]): ReadonlySet<string> {
    return new Set(
      groups.flatMap((group) => {
        const { reads, nonDestructiveWrites, destructiveWrites } = toolGroupOperations[group];
        return [...reads, ...nonDestructiveWrites, ...destructiveWrites];
      }),
    );
  }

  isDestructive(operationId: string): boolean {
    return ToolGroupSchema.options.some((group) =>
      toolGroupOperations[group].destructiveWrites.includes(operationId),
    );
  }

  subjects(groups: readonly ToolGroup[]): string[] {
    return ToolGroupSchema.options
      .filter((group) => groups.includes(group))
      .map((group) => toolGroupOperations[group].subject);
  }
}

export const toolGroupCatalog: ToolGroupCatalog = new StaticToolGroupCatalog();
