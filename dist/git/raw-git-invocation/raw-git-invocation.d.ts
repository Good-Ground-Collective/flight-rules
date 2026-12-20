import { z } from "zod";
declare const RawGitInvocationPropsSchema: z.ZodObject<{
    args: z.ZodArray<z.ZodString>;
    reason: z.ZodString;
    coAuthor: z.ZodOptional<z.ZodString>;
    cwd: z.ZodDefault<z.ZodString>;
    readStdin: z.ZodDefault<z.ZodCustom<() => string, () => string>>;
}, z.core.$strip>;
export type RawGitInvocationProps = z.input<typeof RawGitInvocationPropsSchema>;
/** The git arguments to run, a note for the person at the terminal, and the cleanup owed afterwards. */
export interface PreparedGitInvocation {
    args: string[];
    note: string | undefined;
    /** Whether the command makes a commit, so the acting identity applies to it. */
    commits: boolean;
    cleanup(): void;
}
/**
 * A raw git command line made safe to run: commit and merge messages lose
 * Claude attribution, including inside `-F` files, which are read and copied
 * to a temporary file so the original is never touched, and the reason is
 * recorded on the commit as a `Flight-Rules-Raw` trailer. Reused messages
 * (`-c`, `-C`, `--fixup`, `--squash`, `--amend` alone) are left as they are,
 * and so is every command that writes no message. Revert, cherry-pick, pull,
 * rebase and am make commits too, so they run as the acting identity, but their
 * messages are left alone.
 */
export declare class RawGitInvocation {
    private readonly args;
    private readonly reason;
    private readonly coAuthor;
    private readonly cwd;
    private readonly readStdin;
    private readonly stripper;
    private tempDirectory;
    private copyCount;
    private stdinRead;
    constructor(props: RawGitInvocationProps);
    /** Whether the arguments run a subcommand that makes a commit, so the acting identity is needed before `prepare()`. */
    makesCommit(): boolean;
    prepare(): PreparedGitInvocation;
    private parse;
    private unchanged;
    private rewriteMessageFlags;
    private copyWithoutAttribution;
    private readStandardInput;
    private readMessageFile;
    private trailers;
    private cleanup;
}
export {};
