export interface MailboxFiles {
    write(path: string, contents: string): void;
    read(path: string): string | undefined;
    remove(path: string): void;
}
/**
 * Follows the mailbox writing rule: folders at mode 0700, a dot-prefixed
 * temporary file at 0600 in the same folder, then a rename, so a reader never
 * sees half a message.
 */
export declare class AtomicMailboxFiles implements MailboxFiles {
    write(path: string, contents: string): void;
    read(path: string): string | undefined;
    remove(path: string): void;
}
export declare const mailboxFiles: MailboxFiles;
