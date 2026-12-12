import {
  GitHubIssueIdSchema,
  GitHubIssueRefCodecPropsSchema,
  RepositoryUrlSchema,
  type GitHubIssueRef,
  type GitHubIssueRefCodecProps,
} from "./github-issue-ref.schema.js";
import { InvalidIssueRefError } from "./invalid-issue-ref-error.js";
import { UnrecognisedRepositoryUrlError } from "./unrecognised-repository-url-error.js";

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
  foreignRepository(ref: { owner: string; repo: string }): string | null;
}

export class GitHubIssueRefCodec implements IssueRefCodec {
  private readonly owner: string;
  private readonly repo: string;

  constructor(props: GitHubIssueRefCodecProps) {
    const validProps = GitHubIssueRefCodecPropsSchema.parse(props);
    this.owner = validProps.owner;
    this.repo = validProps.repo;
  }

  parse(id: string): GitHubIssueRef {
    const parsed = GitHubIssueIdSchema.safeParse(id);
    if (!parsed.success) throw new InvalidIssueRefError(id);

    return {
      owner: parsed.data.owner ?? this.owner,
      repo: parsed.data.repo ?? this.repo,
      number: parsed.data.number,
    };
  }

  format(ref: GitHubIssueRef): string {
    if (this.isConfiguredRepository(ref)) return String(ref.number);
    return `${ref.owner}/${ref.repo}#${ref.number}`;
  }

  formatFromRepositoryUrl(repositoryUrl: string, number: number): string {
    const parsed = RepositoryUrlSchema.safeParse(repositoryUrl);
    if (!parsed.success) throw new UnrecognisedRepositoryUrlError(repositoryUrl);

    return this.format({ ...parsed.data, number });
  }

  sameIssue(a: GitHubIssueRef, b: GitHubIssueRef): boolean {
    return (
      a.number === b.number &&
      a.owner.toLowerCase() === b.owner.toLowerCase() &&
      a.repo.toLowerCase() === b.repo.toLowerCase()
    );
  }

  foreignRepository(ref: { owner: string; repo: string }): string | null {
    return this.isConfiguredRepository(ref) ? null : `${ref.owner}/${ref.repo}`;
  }

  private isConfiguredRepository(ref: { owner: string; repo: string }): boolean {
    return (
      ref.owner.toLowerCase() === this.owner.toLowerCase() &&
      ref.repo.toLowerCase() === this.repo.toLowerCase()
    );
  }
}
