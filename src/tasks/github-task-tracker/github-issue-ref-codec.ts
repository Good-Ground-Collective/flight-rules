import {
  GitHubIssueIdSchema,
  GitHubIssueRefCodecPropsSchema,
  RepositoryUrlSchema,
  type GitHubIssueRef,
  type GitHubIssueRefCodecProps,
} from "./github-issue-ref.schema.js";
import { InvalidIssueRefError } from "./invalid-issue-ref-error.js";

/**
 * Reads and writes issue ids for one configured repository. An issue in the
 * configured repository is the bare number it has always been; an issue that
 * lives elsewhere is written `owner/repo#n` so it can be told apart from a
 * local issue that happens to share its number. A response without a
 * recognisable `repository_url` is read as an issue of the configured
 * repository.
 */
export interface IssueRefCodec {
  parse(id: string): GitHubIssueRef;
  format(ref: GitHubIssueRef): string;
  formatFromRepositoryUrl(repositoryUrl: string | undefined, number: number): string;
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

  formatFromRepositoryUrl(repositoryUrl: string | undefined, number: number): string {
    const parsed = RepositoryUrlSchema.safeParse(repositoryUrl);
    if (!parsed.success) return String(number);

    return this.format({ ...parsed.data, number });
  }

  private isConfiguredRepository(ref: GitHubIssueRef): boolean {
    return (
      ref.owner.toLowerCase() === this.owner.toLowerCase() &&
      ref.repo.toLowerCase() === this.repo.toLowerCase()
    );
  }
}
