import { z } from "zod";
import { GitHubBotProfile } from "../github-bot-profile.js";
import { CoAuthorSchema } from "./co-author.schema.js";
import type { GitHubAppIdentity } from "./github-app-identity.js";

const EnvTokenPropsSchema = z.object({
  token: z.string().min(1),
  slug: z.string().min(1),
  coAuthor: CoAuthorSchema.optional(),
});
export type EnvTokenGitHubAppIdentityProps = z.input<typeof EnvTokenPropsSchema>;

/** Acts as the app with a ready-made token handed in through the environment. */
export class EnvTokenGitHubAppIdentity implements GitHubAppIdentity {
  readonly login: string;
  private readonly token: string;
  private readonly appCoAuthor: { name: string; email: string } | undefined;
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

  botUserId(): Promise<number> {
    return this.bot.userId();
  }

  commitIdentity(): Promise<{ name: string; email: string }> {
    return this.bot.commitIdentity();
  }

  coAuthor(): { name: string; email: string } | undefined {
    return this.appCoAuthor;
  }
}
