import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const FlightRulesHomePropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  home: z.string().default(() => homedir()),
});
export type FlightRulesHomeProps = z.input<typeof FlightRulesHomePropsSchema>;

/**
 * Where flight-rules keeps its own state: `$FLIGHT_RULES_HOME` when set,
 * otherwise `.flight-rules` in the user's home directory. State that belongs
 * to no single repository, such as a mission that spans several, lives here.
 */
export class FlightRulesHome {
  private readonly env: Record<string, string | undefined>;
  private readonly home: string;

  constructor(props: FlightRulesHomeProps = {}) {
    const parsed = FlightRulesHomePropsSchema.parse(props);
    this.env = parsed.env;
    this.home = parsed.home;
  }

  root(): string {
    const override = this.env["FLIGHT_RULES_HOME"];
    return override !== undefined && override !== "" ? override : join(this.home, ".flight-rules");
  }

  path(...parts: string[]): string {
    return join(this.root(), ...parts);
  }
}
