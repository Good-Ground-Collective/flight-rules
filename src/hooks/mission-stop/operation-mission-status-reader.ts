import { createFlightRules } from "../../flight-rules/flight-rules.js";
import { RegistryCommandOperationClient } from "../../operations/command-operation-client.js";
import { DefaultTrackerReadOperations } from "../../operations/tracker-read-operations.js";
import { missionSnapshotSchema, type MissionSnapshot } from "@good-ground-collective/agentic-communication-standards";
import type { MissionScope } from "../mission-marker/mission-marker.schema.js";

/**
 * Computes mission status in-process through the `mission-status` operation,
 * resolving config, tracker and git for the repository the mission started
 * in rather than the hook's working directory. Nothing is loaded until
 * `read` runs, so sessions without a mission never pay for it.
 */
export class OperationMissionStatusReader {
  async read(scope: MissionScope, id: string, cwd: string): Promise<MissionSnapshot> {
    const flightRules = createFlightRules({ cwd, ghLogin: true, jiraLogin: true });
    const operations = new DefaultTrackerReadOperations({
      getTracker: () => flightRules.tracker(),
      getPrHost: () => flightRules.prHost(),
      getPrHostFor: (repository: string) => flightRules.prHost(undefined, repository),
      getCloneLocator: () => flightRules.cloneLocator(),
      getConfig: () => flightRules.config(),
      cwd,
    });
    const client = new RegistryCommandOperationClient({ registry: operations.registry() });
    return client.invoke("mission-status", { scope, id }, missionSnapshotSchema);
  }
}
