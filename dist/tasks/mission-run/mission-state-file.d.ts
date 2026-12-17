/**
 * The two recipes a mission's state files share: the file name is the first 32
 * hex digits of a sha256 over the JSON of the key parts, and a file is written
 * by a temporary file in the same folder renamed into place, the folder 0700
 * and the file 0600. Stored runs and stored questions both use it, so a change
 * to either recipe is made once.
 */
export declare class MissionStateFile {
    /** The file name for the key parts, `<digest>.json`. */
    fileName(parts: string[]): string;
    /** Writes `value` as JSON to `file` in `folder` through a temporary file, so a reader never sees half a file. */
    write(folder: string, file: string, value: unknown): void;
}
