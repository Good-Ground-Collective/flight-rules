import { createFlightRules, type FlightRules } from "../flight-rules/flight-rules.js";
import { Command, Option } from "commander";
import { parse } from "node:path";
import { configScopes } from "../shared/config-store.js";
import { processEnvironment } from "../shared/env.js";
import { createDocCommand } from "../bundled-docs/commands/doc/command.js";
import { DocOperation } from "../operations/doc-operation.js";
import { DefaultLocalDiscoveryOperations } from "../operations/local-discovery-operations.js";
import { DefaultReviewOperations } from "../operations/review-operations.js";
import { CommanderLocalDiscoveryCli } from "../operations/local-discovery-cli.js";
import {
  LaunchOperationAccessPolicy,
  MapOperationRegistry,
} from "../operations/operation-registry.js";
import { DocCharterCatalog } from "../bundled-docs/charter-catalog/charter-catalog.js";
import { createReviewCommand } from "../code-review/commands/command.js";
import type { Config } from "../shared/config.js";
import { createMissionCommand } from "../tasks/commands/mission/command.js";
import { createAskCommand } from "../session-mailbox/commands/ask/command.js";
import { createShowCommand } from "../session-mailbox/commands/show/command.js";
import { createCommentsCommand } from "../session-mailbox/commands/comments/command.js";
import { createEpicCommand } from "../tasks/commands/epic/command.js";
import { createInitiativeCommand } from "../tasks/commands/initiative/command.js";
import { createTicketCommand } from "../tasks/commands/ticket/command.js";
import { createTddCommand } from "../tasks/commands/tdd/command.js";
import { createUsersCommand } from "../tasks/commands/users/command.js";
import { GitRepositoryPaths } from "../bundled-docs/charter-catalog/repository-paths.js";
import { createHookCommand } from "../hooks/commands/hook/command.js";
import type { TaskTracker } from "../tasks/task-tracker/task-tracker.js";
import { createWorktreeCommand } from "../git/commands/worktree/command.js";
import { ActingCommitAttribution } from "../github-app/acting-commit-attribution.js";
import { createGitCommand } from "../git/commands/commit/command.js";
import {
  createBranchNameCommand,
  createCommitMessageCommand,
} from "../git/commands/message/command.js";
import type { PullRequestHost } from "../pr/pull-request-host/pull-request-host.js";
import { createPrCommand } from "../pr/commands/pr/command.js";
import { appVersion } from "../version.js";
import { createAgentsCommand } from "../plugins/commands/agents/command.js";
import { cliRouteCoverage } from "../operations/cli-coverage.js";
import { DefaultTrackerEntityOperations } from "../operations/tracker-entity-operations.js";
import { DefaultMergeCoAuthorResolver } from "../github-app/merge-co-author-resolver.js";
import { DefaultIdentityOperations } from "../operations/identity-operations.js";
import { createWhoamiCommand } from "../github-app/commands/whoami/command.js";
import { createMcpCommand } from "../mcp/command.js";
import { createAuthCommand } from "../atlassian-sign-in/commands/auth/command.js";
import type { CloneLocator } from "../git/clone-locator/clone-locator.js";
import { DefaultRepositoryOperations } from "../operations/repository-operations.js";
import { createRepositoryCommand } from "../git/commands/repository/command.js";
import { DefaultPrOperations } from "../operations/pr-operations.js";
import { TrackerTicketLifecycleAdvancer } from "../tasks/ticket-lifecycle/ticket-lifecycle-advancer.js";

export function buildProgram(
  getTracker: (overrideTracker?: string, actAs?: "me") => TaskTracker,
  getConfig: (overrideTracker?: string) => Config,
  getPrHost: (overrideTracker?: string, overrideRepository?: string, actAs?: "me") => PullRequestHost,
  getConfigPath: () => string = () => createFlightRules().configPath(),
  services: Pick<
    FlightRules,
    | "git"
    | "gitConfigOperations"
    | "probe"
    | "readiness"
    | "docs"
    | "configStore"
    | "reviewOperations"
    | "installation"
    | "host"
    | "evidence"
    | "ticketShapes"
    | "mappingFieldCheck"
    | "pluginVersionCheck"
  > &
    Partial<Pick<FlightRules, "cloneLocator" | "trackerIdentity" | "identity">> = createFlightRules(),
): Command {
  const launchCwd = process.cwd();
  const program = new Command("flight-rules");
  program.version(appVersion);
  program.exitOverride();
  program.enablePositionalOptions();
  program.option("--tracker <tracker>", "override the configured tracker for this run");
  program.option("--repository <owner/repo>", "select the pull request host repository for this run");
  program.addOption(
    new Option("--as <who>", "act as someone other than the configured identity for this run; only \"me\"").choices(["me"]),
  );

  let overrideTracker: string | undefined;
  let overrideRepository: string | undefined;
  let actAs: "me" | undefined;
  program.hook("preAction", () => {
    const value = program.opts()["tracker"];
    overrideTracker = typeof value === "string" ? value : undefined;
    const repository = program.opts()["repository"];
    overrideRepository = typeof repository === "string" ? repository : undefined;
    actAs = program.opts()["as"] === "me" ? "me" : undefined;
  });

  const tracker = (): TaskTracker => getTracker(overrideTracker, actAs);
  const config = (): Config => getConfig(overrideTracker);
  const prHost = (): PullRequestHost => getPrHost(overrideTracker, overrideRepository, actAs);
  const trackerIdentity = (): string =>
    services.trackerIdentity?.(overrideTracker) ?? createFlightRules({ cwd: launchCwd, actAs }).trackerIdentity(overrideTracker);

  const actingIdentity = () => services.identity?.(actAs) ?? createFlightRules({ cwd: launchCwd, actAs }).identity(actAs);

  program.addCommand(createAgentsCommand(() => services.installation()));
  program.addCommand(createHookCommand());
  const docOperation = new DocOperation({ getResolver: () => services.docs() });
  const localOperations = new DefaultLocalDiscoveryOperations({
    cwd: launchCwd,
    getConfig: config,
    getConfigStore: () => services.configStore(),
    getCharters: () => new DocCharterCatalog({ docs: services.docs() }),
    getRepositoryPaths: () => new GitRepositoryPaths({ cwd: launchCwd }),
    getEvidence: () => services.evidence(),
    getReadiness: () => services.readiness(actAs),
    getProbe: () => services.probe(),
    getTracker: tracker,
    getConfigPath,
    getTicketShapes: () => services.ticketShapes(),
    getFieldCheck: () => services.mappingFieldCheck(),
    getPluginVersionCheck: () => services.pluginVersionCheck(),
  });
  let cloneLocator: CloneLocator | undefined;
  const locateClones = (): CloneLocator => (cloneLocator ??= services.cloneLocator?.() ?? createFlightRules({ cwd: launchCwd, actAs }).cloneLocator());
  const operationRegistry = new MapOperationRegistry({
    operations: [
      docOperation,
      ...localOperations.operations(),
      ...(
        services.gitConfigOperations?.(
          {
            scopes: [...configScopes],
            roots: [parse(launchCwd).root],
          },
          () => actAs,
        ) ??
        createFlightRules({ cwd: launchCwd }).gitConfigOperations(
          {
            scopes: [...configScopes],
            roots: [parse(launchCwd).root],
          },
          () => actAs,
        )
      ).operations(),
      ...new DefaultIdentityOperations({
        getIdentity: actingIdentity,
        cwd: launchCwd,
      }).operations(),
      ...new DefaultReviewOperations({ cwd: launchCwd }).operations(),
      ...new DefaultTrackerEntityOperations({
        getTracker: tracker,
        getPrHost: prHost,
        getPrHostFor: (repository: string) => getPrHost(overrideTracker, repository, actAs),
        getCloneLocator: locateClones,
        getConfig: config,
        getTrackerIdentity: trackerIdentity,
        cwd: launchCwd,
      }).operations(),
      ...new DefaultRepositoryOperations({
        getCloneLocator: locateClones,
      }).operations(),
      ...new DefaultPrOperations({
        cwd: launchCwd,
        getHost: prHost,
        getMergeCoAuthor: () => new DefaultMergeCoAuthorResolver().resolve(actingIdentity()),
        getAdvancer: () => TrackerTicketLifecycleAdvancer.fromConfig(tracker(), config()),
      }).operations(),
    ],
    policy: new LaunchOperationAccessPolicy({
      allowedEffects: ["read", "write", "process", "network"],
    }),
  });
  program.addCommand(createPrCommand(operationRegistry));
  program.addCommand(createWhoamiCommand(operationRegistry));
  program.addCommand(createEpicCommand(tracker, prHost, config, operationRegistry));
  program.addCommand(
    createAskCommand({
      getHost: (resolution) => services.host(resolution),
    }),
  );
  program.addCommand(createShowCommand());
  program.addCommand(createCommentsCommand());
  program.addCommand(createMissionCommand(tracker, prHost, config, operationRegistry, { trackerIdentity }));
  program.addCommand(createInitiativeCommand(tracker, prHost, config, operationRegistry));
  program.addCommand(createTicketCommand(tracker, operationRegistry));
  program.addCommand(createTddCommand(tracker, operationRegistry));
  program.addCommand(createUsersCommand(tracker, operationRegistry));
  program.addCommand(
    createGitCommand(
      operationRegistry,
      () => createFlightRules({ cwd: launchCwd, actAs }).git(),
      undefined,
      () => new ActingCommitAttribution({ getIdentity: actingIdentity }).resolve(),
      actingIdentity,
    ),
  );
  program.addCommand(createWorktreeCommand(config, { getAdvancer: () => TrackerTicketLifecycleAdvancer.fromConfig(tracker(), config()), trackerIdentity }));
  program.addCommand(createRepositoryCommand(operationRegistry));
  program.addCommand(createCommitMessageCommand(operationRegistry));
  program.addCommand(createBranchNameCommand(operationRegistry));
  new CommanderLocalDiscoveryCli({
    registry: operationRegistry,
  }).addTo(program);
  program.addCommand(
    createDocCommand({
      getResolver: () => services.docs(),
      operation: docOperation,
      registry: operationRegistry,
    }),
  );
  program.addCommand(
    createReviewCommand({
      registry: operationRegistry,
      defaultCwd: launchCwd,
      createTrustedRegistry: (launch) =>
        new MapOperationRegistry({
          operations: services.reviewOperations(launch).operations(),
          policy: new LaunchOperationAccessPolicy({
            allowedEffects: ["read", "process", "network"],
          }),
        }),
    }),
  );
  program.addCommand(createMcpCommand());
  program.addCommand(
    createAuthCommand({
      env: processEnvironment.snapshot(),
      configuredValues: () => services.configStore().inspect().values,
    }),
  );
  cliRouteCoverage.check(program, operationRegistry);
  return program;
}

// eslint-disable-next-line preflight/no-loose-functions -- run is module-level behaviour awaiting a home on a service; tracked in KAN-39
export async function run(
  argv: string[],
  flightRules: FlightRules = createFlightRules(),
): Promise<void> {
  await buildProgram(
    (override, actAs) =>
      actAs === undefined ? flightRules.tracker(override) : flightRules.tracker(override, actAs),
    (override) => flightRules.config(override),
    (override, repository, actAs) =>
      actAs === undefined
        ? flightRules.prHost(override, repository)
        : flightRules.prHost(override, repository, actAs),
    () => flightRules.configPath(),
    flightRules,
  ).parseAsync(argv, {
    from: "user",
  });
}
