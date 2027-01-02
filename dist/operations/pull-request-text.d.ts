export interface PullRequestText {
    /** The text with its attribution lines removed; text with nothing but whitespace left becomes empty. */
    withoutAttribution(text: string): string;
    /** Why text with nothing left is rejected: it was written blank, or held only attribution lines. */
    emptyReason(text: string): string;
}
export declare class UnattributedPullRequestText implements PullRequestText {
    private readonly stripper;
    withoutAttribution(text: string): string;
    emptyReason(text: string): string;
}
export declare const pullRequestText: PullRequestText;
