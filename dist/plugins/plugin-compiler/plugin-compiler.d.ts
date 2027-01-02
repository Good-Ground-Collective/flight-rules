import { z } from "zod";
declare const NativePluginCompilerPropsSchema: z.ZodObject<{
    sourceDir: z.ZodString;
}, z.core.$strict>;
declare const PluginHostSchema: z.ZodEnum<{
    claude: "claude";
    codex: "codex";
}>;
export type PluginHost = z.infer<typeof PluginHostSchema>;
/**
 * Writes the plugin's MCP server is not granted. Its grants are fixed when it
 * starts, a merge or an epic close can't be undone, and `pr-thread-resolve`
 * has an input that skips its own rules.
 */
export declare const pluginWithheldWrites: readonly ["pr-merge", "pr-thread-resolve", "epic-close"];
export interface CompiledPlugin {
    directory: string;
    agents: string[];
    diagnostics: string[];
}
export interface PluginCompiler {
    compile(host?: PluginHost): CompiledPlugin;
}
export declare class InvalidPluginSourceError extends Error {
    name: string;
}
/** Assembles native packages without rewriting canonical skills or retaining stale generated resources. */
export declare class NativePluginCompiler implements PluginCompiler {
    private readonly sourceDir;
    constructor(props: z.infer<typeof NativePluginCompilerPropsSchema>);
    compile(host?: PluginHost): CompiledPlugin;
    /** People's permission rules contain the server name, so renaming it breaks them. */
    private claudeMcpServers;
    private validateSource;
    private copyDirectory;
}
export {};
