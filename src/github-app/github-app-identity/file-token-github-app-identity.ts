import { z } from "zod";
import { TokenFileModeError, UnusableTokenFileError } from "../github-app-errors.js";
import { GitHubBotProfile } from "../github-bot-profile.js";
import { type GitIdentity, GitIdentitySchema } from "../../git/git-identity/git-identity.schema.js";
import { TokenFile } from "../../shared/token-file/token-file.js";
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
 * The {@link TokenFile} is read on every use, so a rewritten token takes effect at once.
 */
export class FileTokenGitHubAppIdentity implements GitHubAppIdentity {
  readonly login: string;
  private readonly props: z.output<typeof FileTokenPropsSchema>;
  private readonly tokenFile: TokenFile;
  private knownBot: GitHubBotProfile | undefined;

  constructor(props: FileTokenGitHubAppIdentityProps) {
    this.props = FileTokenPropsSchema.parse(props);
    this.login = new GitHubBotProfile({ slug: this.props.slug }).login();
    this.tokenFile = new TokenFile({ path: this.props.tokenFile });
  }

  async installationToken(): Promise<string> {
    const token = await this.tokenFile.content();
    if (token === undefined) throw new UnusableTokenFileError("is missing or cannot be read");
    if (token === "") throw new UnusableTokenFileError("is empty");
    return token;
  }

  evict(): void {}

  async verifyTokenFileMode(): Promise<void> {
    const permissions = await this.tokenFile.permissions();
    if (permissions.access === "unreadable") throw new UnusableTokenFileError("is missing or cannot be read");
    if (permissions.access === "shared") throw new TokenFileModeError(permissions.mode);
  }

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
}
