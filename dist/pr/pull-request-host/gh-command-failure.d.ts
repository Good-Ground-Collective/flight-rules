import { z } from 'zod';
declare const GhCommandFailurePropsSchema: z.ZodObject<{
    error: z.ZodUnknown;
}, z.core.$strip>;
export type GhCommandFailureProps = z.input<typeof GhCommandFailurePropsSchema>;
/** What a failed `gh` call left behind: the stdout and stderr the child process printed, and a one-line description. */
export declare class GhCommandFailure {
    private readonly error;
    constructor(props: GhCommandFailureProps);
    get stdout(): string | undefined;
    get stderr(): string | undefined;
    /** The first non-empty line of stderr, or of the error's own message when stderr is missing or blank. */
    describe(): string;
    private readString;
}
export {};
