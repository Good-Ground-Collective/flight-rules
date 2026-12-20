import { Octokit } from "@octokit/rest";
import { z } from "zod";
import { BotSlugSchema, FileInstallationTokenCache } from "./installation-token-cache.js";
import type { GitIdentity } from "./github-app-identity/git-identity.schema.js";

const BotUserSchema = z.object({ id: z.number().int().positive() });

const GitHubBotProfilePropsSchema = z.object({
  slug: z.string().min(1),
  store: z
    .object({ appId: z.number().int().positive(), cache: z.instanceof(FileInstallationTokenCache) })
    .optional()
    .describe("Where to keep the bot user id between runs; without it the id lives in memory only."),
  token: z
    .string()
    .optional()
    .describe("Token for the lookup; the endpoint is public, so a key-based identity passes none."),
});
export type GitHubBotProfileProps = z.input<typeof GitHubBotProfilePropsSchema>;

/** The app's bot user, `<slug>[bot]`, whose id forms its noreply email. */
export class GitHubBotProfile {
  private readonly slug: string;
  private readonly token: string | undefined;
  private readonly store: z.output<typeof GitHubBotProfilePropsSchema>["store"];
  private id: number | undefined;

  constructor(props: GitHubBotProfileProps) {
    const parsed = GitHubBotProfilePropsSchema.parse(props);
    this.slug = parsed.slug;
    this.token = parsed.token;
    this.store = BotSlugSchema.safeParse(parsed.slug).success ? parsed.store : undefined;
  }

  login(): string {
    return `${this.slug}[bot]`;
  }

  async userId(): Promise<number> {
    if (this.id === undefined) this.id = this.store?.cache.readBotUserId(this.store.appId, this.slug);
    if (this.id === undefined) {
      const octokit = new Octokit(this.token === undefined ? {} : { auth: this.token });
      const response = await octokit.request("GET /users/{username}", { username: this.login() });
      this.id = BotUserSchema.parse(response.data).id;
      this.store?.cache.writeBotUserId(this.store.appId, this.slug, this.id);
    }
    return this.id;
  }

  async commitIdentity(): Promise<GitIdentity> {
    return { name: this.login(), email: `${await this.userId()}+${this.login()}@users.noreply.github.com` };
  }
}
