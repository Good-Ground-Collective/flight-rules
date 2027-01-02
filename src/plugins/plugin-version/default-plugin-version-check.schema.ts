import { z } from "zod";
import type { CommandVersion } from "./command-version.js";
import type { InstalledPlugin } from "./installed-plugin.js";

export const DefaultPluginVersionCheckPropsSchema = z.object({
  plugin: z.custom<InstalledPlugin>((value) => typeof value === "object" && value !== null),
  command: z.custom<CommandVersion>((value) => typeof value === "object" && value !== null),
});
export type DefaultPluginVersionCheckProps = z.input<typeof DefaultPluginVersionCheckPropsSchema>;
