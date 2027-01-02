import { z } from "zod";

export const ClaudeInstalledPluginPropsSchema = z.object({
  cwd: z.string().min(1),
  env: z.record(z.string(), z.string().optional()),
});
export type ClaudeInstalledPluginProps = z.input<typeof ClaudeInstalledPluginPropsSchema>;

/** Ordered from the scope that yields to all others to the one that overrides them. */
export const ClaudeInstallScopeSchema = z.enum(["user", "project", "local", "managed"]);

const ClaudeInstallSchema = z.object({
  scope: ClaudeInstallScopeSchema,
  projectPath: z.string().optional(),
  version: z.string(),
});
export type ClaudeInstall = z.infer<typeof ClaudeInstallSchema>;

/** Claude Code's `plugins/installed_plugins.json`. An entry that can't be read lists no installs. */
export const ClaudeInstalledPluginsRecordSchema = z.object({
  plugins: z.record(z.string(), z.array(ClaudeInstallSchema).catch([])),
});
