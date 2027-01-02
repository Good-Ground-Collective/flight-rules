import type { Command } from "commander";
import { z } from "zod";
import { CliRouteSchema, OperationIdSchema, type CliRoute } from "./operation.schema.js";
import type { OperationCatalog } from "./operation-registry.js";

const RouteDispositionSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("supported"),
    route: CliRouteSchema,
    operationId: OperationIdSchema,
  }),
  z.object({
    status: z.literal("pending-migration"),
    route: CliRouteSchema,
    operationId: OperationIdSchema,
  }),
  z.object({ status: z.literal("excluded"), route: CliRouteSchema, reason: z.string().min(1) }),
]);
const CliRouteCoveragePropsSchema = z.object({ entries: z.array(RouteDispositionSchema) });

export type RouteDisposition = z.infer<typeof RouteDispositionSchema>;

export interface CliRouteCoverage {
  check(program: Command, catalog: OperationCatalog): CliRoute[];
  assertComplete(program: Command, catalog: OperationCatalog): void;
  list(): RouteDisposition[];
}

export class CliRouteCoverageError extends Error {
  override name = "CliRouteCoverageError";
}

/** Explicitly records how each executable CLI route is served by the shared core. */
export class ManifestCliRouteCoverage implements CliRouteCoverage {
  private readonly entries: RouteDisposition[];

  constructor(props: z.input<typeof CliRouteCoveragePropsSchema>) {
    this.entries = CliRouteCoveragePropsSchema.parse(props).entries;
  }

  check(program: Command, catalog: OperationCatalog): CliRoute[] {
    const discovered = ManifestCliRouteCoverage.discover(program);
    const byPath = new Map<string, RouteDisposition>();
    for (const entry of this.entries) {
      const key = ManifestCliRouteCoverage.routeKey(entry.route.path);
      if (byPath.has(key)) throw new CliRouteCoverageError(`Duplicate route disposition: ${key}`);
      byPath.set(key, entry);
    }

    const discoveredKeys = discovered.map((route) => ManifestCliRouteCoverage.routeKey(route.path));
    const actual = new Set(discoveredKeys);
    if (actual.size !== discoveredKeys.length) {
      const duplicate = discoveredKeys.find((key, index) => discoveredKeys.indexOf(key) !== index);
      throw new CliRouteCoverageError(`Duplicate actionable CLI route: ${duplicate ?? "unknown"}`);
    }

    const missing = discovered
      .filter((route) => !byPath.has(ManifestCliRouteCoverage.routeKey(route.path)))
      .map((route) => ManifestCliRouteCoverage.routeKey(route.path));
    const stale = this.entries
      .filter((entry) => !actual.has(ManifestCliRouteCoverage.routeKey(entry.route.path)))
      .map((entry) => ManifestCliRouteCoverage.routeKey(entry.route.path));
    if (missing.length > 0 || stale.length > 0) {
      throw new CliRouteCoverageError(
        `CLI route coverage drift; missing: ${missing.join(", ") || "none"}; unknown: ${stale.join(", ") || "none"}`,
      );
    }

    for (const route of discovered) {
      const entry = byPath.get(ManifestCliRouteCoverage.routeKey(route.path));
      if (entry === undefined)
        throw new CliRouteCoverageError(
          `Missing disposition: ${ManifestCliRouteCoverage.routeKey(route.path)}`,
        );
      if (!ManifestCliRouteCoverage.sameAliases(route.aliases, entry.route.aliases)) {
        throw new CliRouteCoverageError(
          `Alias coverage drift: ${ManifestCliRouteCoverage.routeKey(route.path)}`,
        );
      }
    }

    this.checkCatalog(catalog.list(), byPath);
    return discovered;
  }

  assertComplete(program: Command, catalog: OperationCatalog): void {
    this.check(program, catalog);
    const pending = this.entries
      .filter((entry) => entry.status === "pending-migration")
      .map((entry) => ManifestCliRouteCoverage.routeKey(entry.route.path));
    if (pending.length > 0)
      throw new CliRouteCoverageError(
        `Core operations remain pending migration: ${pending.join(", ")}`,
      );
  }

  list(): RouteDisposition[] {
    return this.entries.map((entry) => structuredClone(entry));
  }

  private checkCatalog(
    operations: ReturnType<OperationCatalog["list"]>,
    dispositions: Map<string, RouteDisposition>,
  ): void {
    const operationIds = new Set<string>();
    const operationRoutes = new Set<string>();

    for (const operation of operations) {
      if (operationIds.has(operation.id))
        throw new CliRouteCoverageError(`Duplicate executable operation id: ${operation.id}`);
      operationIds.add(operation.id);

      const key = ManifestCliRouteCoverage.routeKey(operation.cli.path);
      if (operationRoutes.has(key))
        throw new CliRouteCoverageError(`Duplicate executable operation route: ${key}`);
      operationRoutes.add(key);

      const disposition = dispositions.get(key);
      if (disposition?.status !== "supported") {
        throw new CliRouteCoverageError(
          `Executable operation ${operation.id} has no supported CLI route: ${key}`,
        );
      }
      if (
        disposition.operationId !== operation.id ||
        !ManifestCliRouteCoverage.sameAliases(operation.cli.aliases, disposition.route.aliases)
      ) {
        throw new CliRouteCoverageError(`Executable operation mapping mismatch: ${key}`);
      }
    }

    for (const disposition of dispositions.values()) {
      if (disposition.status !== "supported") continue;

      const matchingOperations = operations.filter(
        (operation) => operation.id === disposition.operationId,
      );
      if (matchingOperations.length !== 1) {
        throw new CliRouteCoverageError(
          `Supported CLI route ${ManifestCliRouteCoverage.routeKey(disposition.route.path)} must map to exactly one executable operation`,
        );
      }
      const operation = matchingOperations[0];
      if (
        operation === undefined ||
        ManifestCliRouteCoverage.routeKey(operation.cli.path) !==
          ManifestCliRouteCoverage.routeKey(disposition.route.path)
      ) {
        throw new CliRouteCoverageError(
          `Supported CLI route mapping mismatch: ${ManifestCliRouteCoverage.routeKey(disposition.route.path)}`,
        );
      }
    }
  }

  static routeKey(path: string[]): string {
    return path.join(" ");
  }

  static sameAliases(left: string[], right: string[]): boolean {
    return left.slice().sort().join("\0") === right.slice().sort().join("\0");
  }

  static discover(program: Command): CliRoute[] {
    const routes: CliRoute[] = [];
    const visit = (command: Command, parentPath: string[]): void => {
      const currentPath =
        command.name() === program.name() && parentPath.length === 0
          ? parentPath
          : [...parentPath, command.name()];
      const actionHandler = Object.getOwnPropertyDescriptor(command, "_actionHandler")?.value;
      if (typeof actionHandler === "function") {
        const aliases = typeof command.aliases === "function" ? command.aliases() : [];
        routes.push({ path: currentPath, aliases: [...aliases] });
      }
      for (const child of command.commands) visit(child, currentPath);
    };

    visit(program, []);
    return routes;
  }
}

const excludedRoutes = [
  {
    path: ["mcp"],
    aliases: [],
    reason:
      "Starts a local stdio transport whose operations are registered from the shared catalog.",
  },
  {
    path: ["auth", "login"],
    aliases: [],
    reason: "Signs a person in through their own browser and terminal on this computer; deliberately not an operation so it is never served over MCP.",
  },
  {
    path: ["auth", "status"],
    aliases: [],
    reason: "Shows the person their own sign-in on this computer; deliberately not an operation so it is never served over MCP.",
  },
  {
    path: ["auth", "logout"],
    aliases: [],
    reason: "Ends a person's sign-in on this computer; deliberately not an operation so it is never served over MCP.",
  },
  {
    path: ["git", "raw"],
    aliases: [],
    reason: "Runs host git with inherited stdio; deliberately not an operation so it is never served over MCP.",
  },
  {
    path: ["git", "force-grant"],
    aliases: [],
    reason: "Records the human's force grant in the repository's git dir; deliberately not an operation so an agent can never create one over MCP.",
  },
  {
    path: ["worktree", "add"],
    aliases: [],
    reason: "Creates a git worktree, runs the repository's package manager and records the worktree in the git dir; a local action on the caller's checkout that an MCP or SDK client has no checkout to run in.",
  },
  {
    path: ["worktree", "list"],
    aliases: [],
    reason: "Reads the worktree registry in the repository's git dir; it describes the caller's local checkout, so it is not served over MCP.",
  },
  {
    path: ["worktree", "remove"],
    aliases: [],
    reason: "Deletes a worktree directory from the caller's checkout; a destructive local action deliberately kept off MCP.",
  },
  {
    path: ["worktree", "sweep"],
    aliases: [],
    reason: "Commits unfinished work to a local park branch and deletes worktree directories from the caller's checkout; a destructive local action deliberately kept off MCP.",
  },
  {
    path: ["worktree", "prune"],
    aliases: [],
    reason: "Drops registry entries and deletes abandoned worktree directories from the caller's checkout; a destructive local action deliberately kept off MCP.",
  },
  {
    path: ["hook", "pre-bash"],
    aliases: ["guard-commit"],
    reason: "Consumes Claude hook payloads and governs host shell commands.",
  },
  {
    path: ["hook", "subagent-status"],
    aliases: [],
    reason: "Consumes Claude Code and Codex sub-agent lifecycle payloads and writes local status files.",
  },
  {
    path: ["hook", "mission-marker"],
    aliases: [],
    reason: "Consumes Claude Code and Codex PostToolUse payloads and writes local mission marker files.",
  },
  {
    path: ["hook", "mission-stop"],
    aliases: [],
    reason: "Consumes Claude Code and Codex Stop payloads and answers the host with a block decision; it is the host's lifecycle hook, not a capability an MCP client calls.",
  },
  {
    path: ["hook", "plugin-version"],
    aliases: [],
    reason: "Consumes a SessionStart payload and answers the host with a line to show the person; it is a lifecycle hook, not a capability an MCP client calls.",
  },
  {
    path: ["ask"],
    aliases: [],
    reason: "Uses the calling shell's host session and the local session mailbox; an MCP or SDK call has no host session.",
  },
  {
    path: ["show"],
    aliases: [],
    reason: "Publishes a file through the calling shell's host session and local session mailbox; an MCP or SDK call has no host session.",
  },
  {
    path: ["comments"],
    aliases: [],
    reason: "Reads the calling shell's host session and the local session mailbox; an MCP or SDK call has no host session.",
  },
  {
    path: ["mission", "start"],
    aliases: [],
    reason: "Records the go-ahead in the local state folder for the calling shell's checkout and announces the mission to the session's mission-marker hook, which only sees shell commands; an MCP call would never arm a marker.",
  },
  {
    path: ["mission", "settle"],
    aliases: [],
    reason: "Writes the settled list of the run that mission start stored for the calling shell's checkout; like mission start, it is the session's own bookkeeping, not a tracker operation.",
  },
  {
    path: ["mission", "hold"],
    aliases: [],
    reason: "Writes the hold onto the run that mission start stored for the calling shell's checkout; like mission settle, it is the mission's local bookkeeping, not a tracker operation.",
  },
  {
    path: ["mission", "unhold"],
    aliases: [],
    reason: "Clears the hold on the stored run of the calling shell's checkout; like mission hold, it is the mission's local bookkeeping, not a tracker operation.",
  },
  {
    path: ["mission", "stop"],
    aliases: [],
    reason: "Announces the end of a mission to the session's mission-marker hook, which only sees shell commands; an MCP call would never clear a marker.",
  },
  {
    path: ["mission", "lease", "acquire"],
    aliases: [],
    reason: "Takes the scope lease for the calling shell's host session without writing a run or a mission marker, so a skill can hold a scope within one turn; an MCP call has no host session.",
  },
  {
    path: ["mission", "lease", "release"],
    aliases: [],
    reason: "Releases the scope lease the calling shell's host session holds; an MCP call has no host session.",
  },
  {
    path: ["mission", "question", "add"],
    aliases: [],
    reason: "Writes the session's own record of a question it just asked a person in the local state folder; an MCP call has no host session.",
  },
  {
    path: ["mission", "question", "list"],
    aliases: [],
    reason: "Reads the session's own record of open questions from the local state folder; it is bookkeeping, not a tracker operation.",
  },
  {
    path: ["mission", "question", "close"],
    aliases: [],
    reason: "Removes a question from the session's own record in the local state folder once it is answered or dropped; it is bookkeeping, not a tracker operation.",
  },
  {
    path: ["agents", "status"],
    aliases: [],
    reason: "Inspects native Codex registration files on the local host.",
  },
  {
    path: ["agents", "install"],
    aliases: [],
    reason: "Installs native Codex agent registrations into host-owned directories.",
  },
];

/** Records domain migration states and the local MCP transport launcher. */
export const cliRouteCoverage: CliRouteCoverage = new ManifestCliRouteCoverage({
  entries: [
    { status: "supported", route: { path: ["doc"], aliases: [] }, operationId: "doc" },
    ...[
      ["tdd create", "tdd-create"],
      ["tdd comment", "tdd-comment"],
      ["epic create", "epic-create"],
      ["epic edit", "epic-edit"],
      ["epic close", "epic-close"],
      ["epic link-initiative", "epic-link-initiative"],
      ["initiative create", "initiative-create"],
      ["initiative edit", "initiative-edit"],
      ["ticket create", "ticket-create"],
      ["ticket edit", "ticket-edit"],
      ["ticket get", "ticket-get"],
      ["ticket transitions", "ticket-transitions"],
      ["ticket block", "ticket-block"],
      ["ticket unblock", "ticket-unblock"],
      ["ticket status", "ticket-status"],
      ["ticket advance", "ticket-advance"],
      ["ticket comment", "ticket-comment"],
      ["ticket label", "ticket-label"],
      ["users get", "users-get"],
      ["tdd edit", "tdd-edit"],
      ["tdd get", "tdd-get"],
      ["epic get", "epic-get"],
      ["epic plan", "epic-plan"],
      ["epic review-plan", "epic-review-plan"],
      ["initiative get", "initiative-get"],
      ["initiative plan", "initiative-plan"],
      ["initiative review-plan", "initiative-review-plan"],
      ["mission status", "mission-status"],
      ["charter", "charter"],
      ["rfc dir", "rfc-dir"],
      ["rfc next-id", "rfc-next-id"],
      ["qa instructions", "qa-instructions"],
      ["qa evidence-dir", "qa-evidence-dir"],
      ["qa validate-evidence", "qa-validate-evidence"],
      ["qa recipe", "qa-recipe"],
      ["config path", "config-path"],
      ["config show", "config-show"],
      ["config set", "config-set"],
      ["config unset", "config-unset"],
      ["git commit", "git-commit"],
      ["git checkout", "git-checkout"],
      ["git push", "git-push"],
      ["git merge", "git-merge"],
      ["repository locate", "repository-locate"],
      ["commit-message", "commit-message"],
      ["branch-name", "branch-name"],
      ["check", "check"],
      ["review schema", "review-schema"],
      ["review validate", "review-validate"],
      ["review render", "review-render"],
      ["review state", "review-state"],
      ["review context", "review-context"],
      ["review plan", "review-plan"],
      ["pr create", "pr-create"],
      ["pr comment", "pr-comment"],
      ["pr edit", "pr-edit"],
      ["pr list", "pr-list"],
      ["pr threads", "pr-threads"],
      ["pr thread-reply", "pr-thread-reply"],
      ["pr thread-resolve", "pr-thread-resolve"],
      ["pr request-review", "pr-request-review"],
      ["pr rerun-review", "pr-rerun-review"],
      ["pr merge-status", "pr-merge-status"],
      ["pr merge", "pr-merge"],
      ["pr update-branch", "pr-update-branch"],
      ["whoami", "whoami"],
    ].map(([path, operationId]) => ({
      status: "supported" as const,
      route: { path: (path ?? "").split(" "), aliases: [] },
      operationId: operationId ?? "",
    })),
    ...excludedRoutes.map((route) => ({
      status: "excluded" as const,
      route,
      reason: route.reason,
    })),
  ],
});
