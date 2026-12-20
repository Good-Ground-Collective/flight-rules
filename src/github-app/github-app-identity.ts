import { Octokit } from "@octokit/rest";
import { z } from "zod";
import { FlightRulesHome } from "../shared/flight-rules-home/flight-rules-home.js";
import { RsaAppJwt } from "./app-jwt.js";
import { AppNotInstalledError, TokenMintError } from "./github-app-errors.js";
import { GitHubBotProfile } from "./github-bot-profile.js";
import { FileInstallationTokenCache, type InstallationTokenCache } from "./installation-token-cache.js";
import { KeyFileGuard } from "./key-file-guard.js";

export interface GitHubAppIdentity {
  /** `<slug>[bot]` */
  readonly login: string;
  /** `repo` is `owner/name`. */
  installationToken(repo: string): Promise<string>;
  /** Drops the cached token for `repo` after a caller saw a 401. */
  evict(repo: string): void;
  botUserId(): Promise<number>;
  commitIdentity(): Promise<{ name: string; email: string }>;
  coAuthor(): { name: string; email: string } | undefined;
}

const CoAuthorSchema = z.object({ name: z.string(), email: z.string() });

const refreshMarginMs = 5 * 60 * 1000;

const KeyFilePropsSchema = z.object({
  appId: z.number().int().positive(),
  slug: z.string().min(1),
  keyPath: z.string().min(1),
  coAuthor: CoAuthorSchema.optional(),
  guard: z.instanceof(KeyFileGuard).default(() => new KeyFileGuard()),
  jwt: z.instanceof(RsaAppJwt).default(() => new RsaAppJwt()),
  cache: z
    .custom<InstallationTokenCache>()
    .default(() => new FileInstallationTokenCache({ flightRulesHome: new FlightRulesHome() })),
});
export type KeyFileGitHubAppIdentityProps = z.input<typeof KeyFilePropsSchema>;

/** Acts as the app by signing a JWT with its private key and minting installation tokens. */
export class KeyFileGitHubAppIdentity implements GitHubAppIdentity {
  readonly login: string;
  private readonly props: z.output<typeof KeyFilePropsSchema>;
  private readonly bot: GitHubBotProfile;

  constructor(props: KeyFileGitHubAppIdentityProps) {
    this.props = KeyFilePropsSchema.parse(props);
    this.bot = new GitHubBotProfile({ slug: this.props.slug });
    this.login = this.bot.login();
  }

  async installationToken(repo: string): Promise<string> {
    const { appId, cache } = this.props;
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
    return new Octokit({ auth: this.props.jwt.sign(this.props.appId, pem) });
  }

  private async installationId(repo: string): Promise<number> {
    const { appId, cache } = this.props;
    const known = cache.readInstallationId(appId, repo);
    if (known !== undefined) return known;
    const [owner, name] = repo.split("/");
    try {
      const response = await this.appOctokit().request("GET /repos/{owner}/{repo}/installation", {
        owner: owner ?? "",
        repo: name ?? "",
      });
      const id = z.object({ id: z.number().int() }).parse(response.data).id;
      cache.writeInstallationId(appId, repo, id);
      return id;
    } catch (error) {
      if (this.statusOf(error) === 404) throw new AppNotInstalledError(repo);
      throw new TokenMintError({ repo, status: this.statusOf(error) });
    }
  }

  private async mint(repo: string, installationId: number) {
    try {
      const response = await this.appOctokit().request("POST /app/installations/{installation_id}/access_tokens", {
        installation_id: installationId,
      });
      const data = z
        .object({
          token: z.string().min(1),
          expires_at: z.string().min(1),
          permissions: z.record(z.string(), z.string()).optional(),
        })
        .parse(response.data);
      return { token: data.token, expiresAt: data.expires_at, permissions: data.permissions ?? {} };
    } catch (error) {
      if (this.statusOf(error) === 404) this.props.cache.evictInstallationId(this.props.appId, repo);
      throw new TokenMintError({ repo, status: this.statusOf(error) });
    }
  }
}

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
