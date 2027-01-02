import { type DefaultPluginVersionCheckProps } from "./default-plugin-version-check.schema.js";
import type { PluginVersionCheck, PluginVersionMismatch } from "./plugin-version-check.js";
export declare class DefaultPluginVersionCheck implements PluginVersionCheck {
    private readonly plugin;
    private readonly command;
    constructor(props: DefaultPluginVersionCheckProps);
    /** The command is only run when there is a plugin to compare it with. */
    mismatch(): Promise<PluginVersionMismatch | undefined>;
}
