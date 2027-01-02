export interface MailboxFiles {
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
/**
 * Follows the mailbox writing rule: folders at mode 0700, a dot-prefixed
 * temporary file at 0600 in the same folder, then a rename, so a reader never
 * sees half a message.
 */
export declare class AtomicMailboxFiles implements MailboxFiles {
    write(path: string, contents: string | Uint8Array): void;
    read(path: string): string | undefined;
    exists(path: string): boolean;
    remove(path: string): void;
    removeUnfinishedWrites(folder: string): void;
    createExclusive(path: string, contents?: string): boolean;
    ageMs(path: string): number | undefined;
}
export declare const mailboxFiles: MailboxFiles;
