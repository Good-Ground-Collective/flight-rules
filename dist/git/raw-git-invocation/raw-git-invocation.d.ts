import { z } from "zod";
declare const RawGitInvocationPropsSchema: z.ZodObject<{
    args: z.ZodArray<z.ZodString>;
    reason: z.ZodString;
    cwd: z.ZodDefault<z.ZodString>;
    readStdin: z.ZodDefault<z.ZodCustom<() => string, () => string>>;
}, z.core.$strip>;
export type RawGitInvocationProps = z.input<typeof RawGitInvocationPropsSchema>;
/** The git arguments to run, a note for the person at the terminal, and the cleanup owed afterwards. */
export interface PreparedGitInvocation {
    args: string[];
    note: string | undefined;
    cleanup(): void;
}
/**
 * A raw git command line made safe to run: commit and merge messages lose
 * Claude attribution, including inside `-F` files, which are read and copied
 * to a temporary file so the original is never touched, and the reason is
 * recorded on the commit as a `Flight-Rules-Raw` trailer. Reused messages
 * (`-c`, `-C`, `--fixup`, `--squash`, `--amend` alone) are left as they are,
 * and so is every command that writes no message.
 */
export declare class RawGitInvocation {
    private readonly args;
    private readonly reason;
    private readonly cwd;
    private readonly readStdin;
    private readonly stripper;
    private tempDirectory;
    private copyCount;
    private stdinRead;
    constructor(props: RawGitInvocationProps);
    prepare(): PreparedGitInvocation;
    private unchanged;
    private rewriteMessageFlags;
    private copyWithoutAttribution;
    private readStandardInput;
    private readMessageFile;
    private trailer;
    private cleanup;
}
export {};
