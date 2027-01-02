/** The version of the `flight-rules` command a shell would run. */
export interface CommandVersion {
    /** Undefined when there is no command, it fails or is too slow, or it reports no release version. */
    read(): Promise<string | undefined>;
}
