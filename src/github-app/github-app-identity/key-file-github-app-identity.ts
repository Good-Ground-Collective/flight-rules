import { Octokit } from "@octokit/rest";
import { z } from "zod";
import { RepositorySlugSchema } from "../../git/repository/repository-slug.schema.js";
import { FlightRulesHome } from "../../shared/flight-rules-home/flight-rules-home.js";
import { RsaAppJwt } from "../app-jwt.js";
import { AppNotInstalledError, TokenMintError } from "../github-app-errors.js";
import { GitHubBotProfile } from "../github-bot-profile.js";
import { FileInstallationTokenCache } from "../installation-token-cache.js";
import { KeyFileGuard } from "../key-file-guard.js";
import { CoAuthorSchema } from "./co-author.schema.js";
import type { GitHubAppIdentity } from "./github-app-identity.js";

const refreshMarginMs = 5 * 60 * 1000;

const KeyFilePropsSchema = z.object({
  appId: z.number().int().positive(),
  slug: z.string().min(1),
  keyPath: z.string().min(1),
  coAuthor: CoAuthorSchema.optional(),
  guard: z.instanceof(KeyFileGuard).default(() => new KeyFileGuard()),
  cache: z
    .instanceof(FileInstallationTokenCache)
    .default(() => new FileInstallationTokenCache({ flightRulesHome: new FlightRulesHome() })),
});
export type KeyFileGitHubAppIdentityProps = z.input<typeof KeyFilePropsSchema>;

const InstallationSchema = z.object({ id: z.number().int() });

const MintResponseSchema = z
  .object({
    token: z.string().min(1),
    expires_at: z.string().min(1),
    permissions: z.record(z.string(), z.string()).default({}),
  })
  .transform((data) => ({ token: data.token, expiresAt: data.expires_at, permissions: data.permissions }));

/** Acts as the app by signing a JWT with its private key and minting installation tokens. */
export class KeyFileGitHubAppIdentity implements GitHubAppIdentity {
  readonly login: string;
  private readonly props: z.output<typeof KeyFilePropsSchema>;
  private readonly bot: GitHubBotProfile;
  private readonly jwt = new RsaAppJwt();

  constructor(props: KeyFileGitHubAppIdentityProps) {
    this.props = KeyFilePropsSchema.parse(props);
    this.bot = new GitHubBotProfile({ slug: this.props.slug });
    this.login = this.bot.login();
  }

  async installationToken(repo: string): Promise<string> {
    const { appId, cache } = this.props;
    const checked = RepositorySlugSchema.safeParse(repo);
    if (!checked.success) {
      throw new Error(`Invalid repository "${repo}": ${checked.error.issues.map((i) => i.message).join("; ")}`);
    }

    const installationId = await this.installationId(repo);
    const cached = cache.readToken(appId, installationId);
    if (cached !== undefined && Date.parse(cached.expiresAt) - Date.now() > refreshMarginMs) return cached.token;

    const minted = await this.mint(repo, installationId);
    cache.writeToken(appId, installationId, minted);
    return minted.token;
  }

  evict(repo: string): void {
    const { appId, cache } = this.props;
    const installationId = cache.readInstallationId(appId, repo);
    if (installationId !== undefined) cache.evictToken(appId, installationId);
  }

  botUserId(): Promise<number> {
    return this.bot.userId();
  }

  commitIdentity(): Promise<{ name: string; email: string }> {
    return this.bot.commitIdentity();
  }

  coAuthor(): { name: string; email: string } | undefined {
    return this.props.coAuthor;
  }

  private statusOf(error: unknown): number | undefined {
    const parsed = z.object({ status: z.number() }).safeParse(error);
    return parsed.success ? parsed.data.status : undefined;
  }

  private appOctokit(): Octokit {
    const pem = this.props.guard.read(this.props.keyPath);
    return new Octokit({ auth: this.jwt.sign(this.props.appId, pem) });
  }

  private async installationId(repo: string): Promise<number> {
    const { appId, cache } = this.props;
    const known = cache.readInstallationId(appId, repo);
    if (known !== undefined) return known;

    const octokit = this.appOctokit();
    const [owner, name] = repo.split("/");
    try {
      const response = await octokit.request("GET /repos/{owner}/{repo}/installation", {
        owner: owner ?? "",
        repo: name ?? "",
      });
      const id = InstallationSchema.parse(response.data).id;
      cache.writeInstallationId(appId, repo, id);
      return id;
    } catch (error) {
      if (this.statusOf(error) === 404) throw new AppNotInstalledError(repo);
      throw new TokenMintError({ repo, status: this.statusOf(error), cause: error });
    }
  }

  private async mint(repo: string, installationId: number) {
    const octokit = this.appOctokit();
    try {
      const response = await octokit.request("POST /app/installations/{installation_id}/access_tokens", {
        installation_id: installationId,
      });
      return MintResponseSchema.parse(response.data);
    } catch (error) {
      if (this.statusOf(error) === 404) this.props.cache.evictInstallationId(this.props.appId, repo);
      throw new TokenMintError({ repo, status: this.statusOf(error), cause: error });
    }
  }
}
