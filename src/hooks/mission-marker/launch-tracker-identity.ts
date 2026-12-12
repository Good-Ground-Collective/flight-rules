import { createFlightRules } from "../../flight-rules/flight-rules.js";

/** Reads the tracker identity a mission runs against from the config and environment of the directory it was launched from. */
export class LaunchTrackerIdentity {
  resolve(launchDir: string): string | undefined {
    try {
      return createFlightRules({ cwd: launchDir }).trackerIdentity();
    } catch {
      return undefined;
    }
  }
}
