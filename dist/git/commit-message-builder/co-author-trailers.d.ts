import { type CoAuthorTrailersProps } from './commit-message.schema.js';
/**
 * The trailers a commit carries before its Flight-Rules ones: the caller's
 * footers without Claude attribution, then each extra co-author as a
 * `Co-authored-by` trailer. Only the first `Co-authored-by` per email, compared
 * case-insensitively, is kept.
 */
export declare class CoAuthorTrailers {
    private readonly footers;
    private readonly coAuthors;
    private readonly stripper;
    constructor(props: CoAuthorTrailersProps);
    list(): string[];
    /** The lower-cased email a `Co-authored-by` line credits, or `undefined` when the line is not one. */
    static emailOf(line: string): string | undefined;
}
