import { Octokit } from "@octokit/rest";
import { z } from "zod";
import { AppNotInstalledError } from "../github-app-errors.js";
import { ParsedRepositorySchema } from "./parsed-repository.schema.js";
import { GitHubBotProfile } from "../github-bot-profile.js";
import { type GitIdentity, GitIdentitySchema } from "../../git/git-identity/git-identity.schema.js";
import type { GitHubAppIdentity } from "./github-app-identity.js";

const EnvTokenPropsSchema = z.object({
  token: z.string().min(1),
  slug: z.string().min(1),
  coAuthor: GitIdentitySchema.optional(),
});
export type EnvTokenGitHubAppIdentityProps = z.input<typeof EnvTokenPropsSchema>;

/** Acts as the app with a ready-made token handed in through the environment. */
export class EnvTokenGitHubAppIdentity implements GitHubAppIdentity {
  readonly login: string;
  private readonly token: string;
  private readonly appCoAuthor: GitIdentity | undefined;
  private readonly bot: GitHubBotProfile;

  constructor(props: EnvTokenGitHubAppIdentityProps) {
    const parsed = EnvTokenPropsSchema.parse(props);
    this.token = parsed.token;
    this.appCoAuthor = parsed.coAuthor;
    this.bot = new GitHubBotProfile({ slug: parsed.slug, token: parsed.token });
    this.login = this.bot.login();
  }

  async installationToken(): Promise<string> {
    return this.token;
  }

  evict(): void {}

  /**
   * Reads `repo` with the supplied token to prove the installation covers it.
   * A 404 means the token's installation does not cover the repository and throws {@link AppNotInstalledError};
   * any other failure propagates unchanged so the caller can classify it.
   */
  async verifyRepositoryAccess(repo: string, signal?: AbortSignal): Promise<void> {
    const parsed = ParsedRepositorySchema.parse(repo);
    try {
      await new Octokit({ auth: this.token }).request("GET /repos/{owner}/{repo}", {
        owner: parsed.owner,
        repo: parsed.name,
        ...(signal === undefined ? {} : { request: { signal } }),
      });
    } catch (error) {
      const status = z.object({ status: z.number() }).safeParse(error);
      if (status.success && status.data.status === 404) throw new AppNotInstalledError(parsed.slug);
      throw error;
    }
  }

  botUserId(): Promise<number> {
    return this.bot.userId();
  }

  commitIdentity(): Promise<GitIdentity> {
    return this.bot.commitIdentity();
  }

  coAuthor(): GitIdentity | undefined {
    return this.appCoAuthor;
  }
}
