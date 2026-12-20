import { Octokit } from "@octokit/rest";
import { z } from "zod";
import type { CoAuthor } from "./github-app-identity/co-author.schema.js";

const BotUserSchema = z.object({ id: z.number().int().positive() });

const GitHubBotProfilePropsSchema = z.object({
  slug: z.string().min(1),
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
  private id: number | undefined;

  constructor(props: GitHubBotProfileProps) {
    const parsed = GitHubBotProfilePropsSchema.parse(props);
    this.slug = parsed.slug;
    this.token = parsed.token;
  }

  login(): string {
    return `${this.slug}[bot]`;
  }

  async userId(): Promise<number> {
    if (this.id === undefined) {
      const octokit = new Octokit(this.token === undefined ? {} : { auth: this.token });
      const response = await octokit.request("GET /users/{username}", { username: this.login() });
      this.id = BotUserSchema.parse(response.data).id;
    }
    return this.id;
  }

  async commitIdentity(): Promise<CoAuthor> {
    return { name: this.login(), email: `${await this.userId()}+${this.login()}@users.noreply.github.com` };
  }
}
