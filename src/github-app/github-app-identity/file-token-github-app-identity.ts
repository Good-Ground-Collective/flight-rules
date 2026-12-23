import { readFile } from "node:fs/promises";
import { z } from "zod";
import { UnusableTokenFileError } from "../github-app-errors.js";
import { GitHubBotProfile } from "../github-bot-profile.js";
import { type GitIdentity, GitIdentitySchema } from "../../git/git-identity/git-identity.schema.js";
import { EnvTokenGitHubAppIdentity } from "./env-token-github-app-identity.js";
import type { GitHubAppIdentity } from "./github-app-identity.js";

const FileTokenPropsSchema = z.object({
  tokenFile: z.string().min(1),
  slug: z.string().min(1),
  coAuthor: GitIdentitySchema.optional(),
});
export type FileTokenGitHubAppIdentityProps = z.input<typeof FileTokenPropsSchema>;

/**
 * Acts as the app with an installation token that whoever started the session keeps current in a file.
 * The file is read on every use and nothing is held in memory, so a rewritten token takes effect at once.
 */
export class FileTokenGitHubAppIdentity implements GitHubAppIdentity {
  readonly login: string;
  private readonly props: z.output<typeof FileTokenPropsSchema>;
  private knownBot: GitHubBotProfile | undefined;

  constructor(props: FileTokenGitHubAppIdentityProps) {
    this.props = FileTokenPropsSchema.parse(props);
    this.login = new GitHubBotProfile({ slug: this.props.slug }).login();
  }

  async installationToken(): Promise<string> {
    const token = (await this.readTokenFile()).trim();
    if (token === "") throw new UnusableTokenFileError("is empty");
    return token;
  }

  evict(): void {}

  /** As {@link EnvTokenGitHubAppIdentity.verifyRepositoryAccess}, with the token the file holds now. */
  async verifyRepositoryAccess(repo: string, signal?: AbortSignal): Promise<void> {
    const token = await this.installationToken();
    await new EnvTokenGitHubAppIdentity({ token, slug: this.props.slug }).verifyRepositoryAccess(repo, signal);
  }

  async botUserId(): Promise<number> {
    return (await this.bot()).userId();
  }

  async commitIdentity(): Promise<GitIdentity> {
    return (await this.bot()).commitIdentity();
  }

  coAuthor(): GitIdentity | undefined {
    return this.props.coAuthor;
  }

  /** Keeps a profile only once its lookup succeeds, so a retry after a failed one uses the current token. */
  private async bot(): Promise<GitHubBotProfile> {
    if (this.knownBot !== undefined) return this.knownBot;

    const bot = new GitHubBotProfile({ slug: this.props.slug, token: await this.installationToken() });
    await bot.userId();
    this.knownBot = bot;
    return bot;
  }

  /** The underlying error is dropped because it quotes the variable's value, which may be a misplaced token. */
  private async readTokenFile(): Promise<string> {
    try {
      return await readFile(this.props.tokenFile, "utf8");
    } catch {
      throw new UnusableTokenFileError("is missing or cannot be read");
    }
  }
}
