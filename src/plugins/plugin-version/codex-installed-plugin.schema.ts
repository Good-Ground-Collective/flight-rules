import { z } from "zod";

export const CodexInstalledPluginPropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()),
});
export type CodexInstalledPluginProps = z.input<typeof CodexInstalledPluginPropsSchema>;
