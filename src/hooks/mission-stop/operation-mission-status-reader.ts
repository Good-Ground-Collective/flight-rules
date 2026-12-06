import { z } from "zod";
import { createFlightRules, type FlightRules } from "../../flight-rules/flight-rules.js";
import { RegistryCommandOperationClient } from "../../operations/command-operation-client.js";
import { DefaultTrackerReadOperations } from "../../operations/tracker-read-operations.js";
import { MissionStatusSchema, type MissionStatus } from "../../tasks/mission-status/mission-status.schema.js";
import type { MissionScope } from "../mission-marker/mission-marker.schema.js";

const OperationMissionStatusReaderPropsSchema = z.object({
  flightRulesFor: z.custom<(cwd: string) => FlightRules>((value) => typeof value === "function").default(() => (cwd: string) => createFlightRules({ cwd })),
});
export type OperationMissionStatusReaderProps = z.input<typeof OperationMissionStatusReaderPropsSchema>;

/**
 * Computes mission status in-process through the `mission-status` operation,
 * resolving config, tracker and git for the repository the mission started
 * in rather than the hook's working directory. Nothing is loaded until
 * `read` runs, so sessions without a mission never pay for it.
 */
export class OperationMissionStatusReader {
  private readonly flightRulesFor: (cwd: string) => FlightRules;

  constructor(props: OperationMissionStatusReaderProps = {}) {
    this.flightRulesFor = OperationMissionStatusReaderPropsSchema.parse(props).flightRulesFor;
  }

  async read(scope: MissionScope, id: string, cwd: string): Promise<MissionStatus> {
    const flightRules = this.flightRulesFor(cwd);
    const operations = new DefaultTrackerReadOperations({
      getTracker: () => flightRules.tracker(),
      getPrHost: () => flightRules.prHost(),
      getConfig: () => flightRules.config(),
      cwd,
    });
    const client = new RegistryCommandOperationClient({ registry: operations.registry() });
    return client.invoke("mission-status", { scope, id }, MissionStatusSchema);
  }
}
