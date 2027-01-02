import type { AtomicFiles } from "./atomic-files.js";
/**
 * Makes folders at mode 0700 and files at 0600. A write goes to a dot-prefixed
 * temporary file in the same folder and is then renamed, so a reader never sees
 * half a file.
 */
export declare class LocalAtomicFiles implements AtomicFiles {
    write(path: string, contents: string | Uint8Array): void;
    read(path: string): string | undefined;
    exists(path: string): boolean;
    remove(path: string): void;
    removeUnfinishedWrites(folder: string): void;
    createExclusive(path: string, contents?: string): boolean;
    ageMs(path: string): number | undefined;
}
export declare const atomicFiles: AtomicFiles;
