/** Reads the tracker identity a mission runs against from the config and environment of the directory it was launched from. */
export declare class LaunchTrackerIdentity {
    resolve(launchDir: string): string | undefined;
}
