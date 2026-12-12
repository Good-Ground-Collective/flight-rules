import { type GitHubIssueRef, type GitHubIssueRefCodecProps } from "./github-issue-ref.schema.js";
/**
 * Reads and writes issue ids for one configured repository. An issue in the
 * configured repository is the bare number it has always been; an issue that
 * lives elsewhere is written `owner/repo#n` so it can be told apart from a
 * local issue that happens to share its number.
 */
export interface IssueRefCodec {
    parse(id: string): GitHubIssueRef;
    format(ref: GitHubIssueRef): string;
    formatFromRepositoryUrl(repositoryUrl: string, number: number): string;
    /** Whether two refs name the same issue: owner and repo compare case-insensitively, the number exactly. */
    sameIssue(a: GitHubIssueRef, b: GitHubIssueRef): boolean;
    /** The `owner/repo` of an issue living outside the configured repository, else null. */
    foreignRepository(ref: {
        owner: string;
        repo: string;
    }): string | null;
}
export declare class GitHubIssueRefCodec implements IssueRefCodec {
    private readonly owner;
    private readonly repo;
    constructor(props: GitHubIssueRefCodecProps);
    parse(id: string): GitHubIssueRef;
    format(ref: GitHubIssueRef): string;
    formatFromRepositoryUrl(repositoryUrl: string, number: number): string;
    sameIssue(a: GitHubIssueRef, b: GitHubIssueRef): boolean;
    foreignRepository(ref: {
        owner: string;
        repo: string;
    }): string | null;
    private isConfiguredRepository;
}
