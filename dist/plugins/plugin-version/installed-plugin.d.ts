export interface InstalledRelease {
    version: string;
    /** The shell command that updates this install. */
    updateCommand: string;
}
/** The flight-rules plugin a host has installed. */
export interface InstalledPlugin {
    /** Undefined when no release version can be told: no plugin, an unreadable record or a development install. */
    find(): InstalledRelease | undefined;
}
