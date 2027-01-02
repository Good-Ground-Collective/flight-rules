export interface PluginVersionMismatch {
    /** Both versions, in words. */
    detail: string;
    /** How to bring the older one up to date. */
    remedy: string;
}
/** Whether the `flight-rules` command on PATH and the installed plugin are the same release. */
export interface PluginVersionCheck {
    /** Undefined when they match or either version can't be told. */
    mismatch(): Promise<PluginVersionMismatch | undefined>;
}
