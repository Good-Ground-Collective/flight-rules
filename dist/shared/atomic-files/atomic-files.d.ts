/** Reads and writes files that only their owner can read. */
export interface AtomicFiles {
    /** Replaces the file in one step, so a reader never sees a partial file. */
    write(path: string, contents: string | Uint8Array): void;
    exists(path: string): boolean;
    read(path: string): string | undefined;
    remove(path: string): void;
    /** Removes the temporary files that writes cut short left in a folder. Only for a folder nothing is writing to. */
    removeUnfinishedWrites(folder: string): void;
    /** Creates the file (empty unless contents are given) only when none exists; false when someone else holds it. */
    createExclusive(path: string, contents?: string): boolean;
    /** Milliseconds since the file was last modified, or undefined when it does not exist. */
    ageMs(path: string): number | undefined;
}
