import { z } from "zod";
import { NativeHostSchema } from "../plugins/native-installation/native-installation.js";
import type { HostSettingsSource } from "../shared/host-settings/host-settings-source.js";
import { ConfigScopeSchema } from "../operations/git-config-operations.js";

export const FlightRulesPropsSchema = z.object({
  cwd: z
    .string()
    .optional()
    .describe("Directory used for config discovery; defaults to process.cwd()"),
  env: z
    .record(z.string(), z.string().optional())
    .optional()
    .describe("Live environment record; defaults to process.env"),
  configPath: z
    .string()
    .optional()
    .describe("Explicit config file, taking precedence over FLIGHT_RULES_CONFIG and discovery"),
  host: NativeHostSchema.optional().describe(
    "Explicit configuration host; otherwise FLIGHT_RULES_HOST, the native package host, or Claude for compatibility",
  ),
  actAs: z
    .literal("me")
    .optional()
    .describe("Act as the owner instead of the configured identity; the default for identity() when it is given no argument"),
  ghLogin: z
    .boolean()
    .default(false)
    .describe("Lets a GitHub tracker use the gh CLI's login when there is no GitHub App and no GITHUB_TOKEN"),
  jiraLogin: z
    .boolean()
    .default(false)
    .describe("Lets a Jira tracker use the login saved by `flight-rules auth login jira` when no Jira token variable is set"),
  configWritePolicy: z
    .object({
      scopes: z.array(ConfigScopeSchema).optional(),
      roots: z.array(z.string().min(1)).optional(),
    })
    .strict()
    .optional(),
});

export type FlightRulesProps = z.input<typeof FlightRulesPropsSchema> & {
  /** The host's settings layers (a host adapter's seam); defaults to Claude Code's. */
  hostSettings?: HostSettingsSource;
};
