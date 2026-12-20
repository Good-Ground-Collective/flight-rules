import { Octokit } from "@octokit/rest";
import { z } from "zod";
import { FlightRulesHome } from "../../shared/flight-rules-home/flight-rules-home.js";
import { RsaAppJwt } from "../app-jwt.js";
import { AppNotInstalledError, InvalidRepositoryError, TokenMintError } from "../github-app-errors.js";
import { InstallationSchema, MintResponseSchema } from "../installation-access-token.schema.js";
import { GitHubBotProfile } from "../github-bot-profile.js";
import { FileInstallationTokenCache } from "../installation-token-cache.js";
import { KeyFileGuard } from "../key-file-guard.js";
import { ParsedRepositorySchema, type ParsedRepository } from "./parsed-repository.schema.js";
import { type GitIdentity, GitIdentitySchema } from "../../git/git-identity/git-identity.schema.js";
import type { GitHubAppIdentity } from "./github-app-identity.js";
import type { CachedInstallationToken } from "../installation-token.schema.js";

const refreshMarginMs = 5 * 60 * 1000;

const KeyFilePropsSchema = z.object({
  appId: z.number().int().positive(),
  slug: z.string().min(1),
  keyPath: z.string().min(1),
  coAuthor: GitIdentitySchema.optional(),
  guard: z.instanceof(KeyFileGuard).default(() => new KeyFileGuard()),
  cache: z
    .instanceof(FileInstallationTokenCache)
    .default(() => new FileInstallationTokenCache({ flightRulesHome: new FlightRulesHome() })),
});
export type KeyFileGitHubAppIdentityProps = z.input<typeof KeyFilePropsSchema>;

/** Acts as the app by signing a JWT with its private key and minting installation tokens. */
export class KeyFileGitHubAppIdentity implements GitHubAppIdentity {
  readonly login: string;
  private readonly props: z.output<typeof KeyFilePropsSchema>;
  private readonly bot: GitHubBotProfile;
  private readonly jwt = new RsaAppJwt();

  constructor(props: KeyFileGitHubAppIdentityProps) {
    this.props = KeyFilePropsSchema.parse(props);
    this.bot = new GitHubBotProfile({
      slug: this.props.slug,
      store: { appId: this.props.appId, cache: this.props.cache },
    });
    this.login = this.bot.login();
  }

  async installationToken(repo: string): Promise<string> {
    const { appId, cache } = this.props;
    const parsed = this.parseRepository(repo);

    const installationId = await this.installationId(parsed);
    const cached = cache.readToken(appId, installationId);
    if (cached !== undefined && Date.parse(cached.expiresAt) - Date.now() > refreshMarginMs) return cached.token;

    const minted = await this.mint(parsed.slug, installationId);
    cache.writeToken(appId, installationId, minted);
    return minted.token;
  }

  /** Confirms the private key file exists and has an owner-only mode, without using it. */
  verifyKeyFile(): void {
    this.props.guard.read(this.props.keyPath);
  }

  /** Asks GitHub which installation covers `repo`, ignoring the cached answer, and caches the new one. */
  async lookupInstallation(repo: string, signal?: AbortSignal): Promise<number> {
    return this.fetchInstallationId(this.parseRepository(repo), signal);
  }

  /** Mints a new installation token for `repo` regardless of any cached one, and caches it. */
  async mintFreshToken(repo: string, signal?: AbortSignal): Promise<CachedInstallationToken> {
    const parsed = this.parseRepository(repo);
    const installationId = await this.installationId(parsed, signal);
    const minted = await this.mint(parsed.slug, installationId, signal);
    this.props.cache.writeToken(this.props.appId, installationId, minted);
    return minted;
  }

  evict(repo: string): void {
    const { appId, cache } = this.props;
    const installationId = cache.readInstallationId(appId, repo);
    if (installationId !== undefined) cache.evictToken(appId, installationId);
  }

  botUserId(): Promise<number> {
    return this.bot.userId();
  }

  commitIdentity(): Promise<GitIdentity> {
    return this.bot.commitIdentity();
  }

  coAuthor(): GitIdentity | undefined {
    return this.props.coAuthor;
  }

  private parseRepository(repo: string): ParsedRepository {
    const checked = ParsedRepositorySchema.safeParse(repo);
    if (!checked.success) {
      throw new InvalidRepositoryError({ repo, reason: checked.error.issues.map((i) => i.message).join("; ") });
    }
    return checked.data;
  }

  private statusOf(error: unknown): number | undefined {
    const parsed = z.object({ status: z.number() }).safeParse(error);
    return parsed.success ? parsed.data.status : undefined;
  }

  private appOctokit(): Octokit {
    const pem = this.props.guard.read(this.props.keyPath);
    return new Octokit({ auth: this.jwt.sign(this.props.appId, pem) });
  }

  private async installationId(repo: ParsedRepository, signal?: AbortSignal): Promise<number> {
    const { appId, cache } = this.props;
    const known = cache.readInstallationId(appId, repo.slug);
    if (known !== undefined) return known;
    return this.fetchInstallationId(repo, signal);
  }

  private async fetchInstallationId(repo: ParsedRepository, signal?: AbortSignal): Promise<number> {
    const { appId, cache } = this.props;
    const octokit = this.appOctokit();
    try {
      const response = await octokit.request("GET /repos/{owner}/{repo}/installation", {
        owner: repo.owner,
        repo: repo.name,
        ...(signal === undefined ? {} : { request: { signal } }),
      });
      const id = InstallationSchema.parse(response.data).id;
      cache.writeInstallationId(appId, repo.slug, id);
      return id;
    } catch (error) {
      if (this.statusOf(error) === 404) throw new AppNotInstalledError(repo.slug);
      throw new TokenMintError({ repo: repo.slug, status: this.statusOf(error), cause: error });
    }
  }

  private async mint(repo: string, installationId: number, signal?: AbortSignal) {
    const octokit = this.appOctokit();
    try {
      const response = await octokit.request("POST /app/installations/{installation_id}/access_tokens", {
        installation_id: installationId,
        ...(signal === undefined ? {} : { request: { signal } }),
      });
      return MintResponseSchema.parse(response.data);
    } catch (error) {
      if (this.statusOf(error) === 404) this.props.cache.evictInstallationId(this.props.appId, repo);
      throw new TokenMintError({ repo, status: this.statusOf(error), cause: error });
    }
  }
}
