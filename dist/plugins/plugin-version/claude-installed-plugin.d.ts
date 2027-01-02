import { type ClaudeInstalledPluginProps } from "./claude-installed-plugin.schema.js";
import type { InstalledPlugin, InstalledRelease } from "./installed-plugin.js";
/**
 * The install that applies to the working directory: a user or managed install applies everywhere, a project or local
 * one inside its project. Where several apply, the scope that overrides wins, then the innermost project.
 */
export declare class ClaudeInstalledPlugin implements InstalledPlugin {
    private readonly cwd;
    private readonly env;
    constructor(props: ClaudeInstalledPluginProps);
    find(): InstalledRelease | undefined;
    private recordedPlugins;
    private applyingInstall;
    private appliesHere;
}
