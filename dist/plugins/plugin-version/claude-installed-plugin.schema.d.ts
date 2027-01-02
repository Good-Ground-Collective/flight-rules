import { z } from "zod";
export declare const ClaudeInstalledPluginPropsSchema: z.ZodObject<{
    cwd: z.ZodString;
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export type ClaudeInstalledPluginProps = z.input<typeof ClaudeInstalledPluginPropsSchema>;
/** Ordered from the scope that yields to all others to the one that overrides them. */
export declare const ClaudeInstallScopeSchema: z.ZodEnum<{
    local: "local";
    user: "user";
    project: "project";
    managed: "managed";
}>;
declare const ClaudeInstallSchema: z.ZodObject<{
    scope: z.ZodEnum<{
        local: "local";
        user: "user";
        project: "project";
        managed: "managed";
    }>;
    projectPath: z.ZodOptional<z.ZodString>;
    version: z.ZodString;
}, z.core.$strip>;
export type ClaudeInstall = z.infer<typeof ClaudeInstallSchema>;
/** Claude Code's `plugins/installed_plugins.json`. An entry that can't be read lists no installs. */
export declare const ClaudeInstalledPluginsRecordSchema: z.ZodObject<{
    plugins: z.ZodRecord<z.ZodString, z.ZodCatch<z.ZodArray<z.ZodObject<{
        scope: z.ZodEnum<{
            local: "local";
            user: "user";
            project: "project";
            managed: "managed";
        }>;
        projectPath: z.ZodOptional<z.ZodString>;
        version: z.ZodString;
    }, z.core.$strip>>>>;
}, z.core.$strip>;
export {};
