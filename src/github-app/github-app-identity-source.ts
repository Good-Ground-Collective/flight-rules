import { z } from "zod";
import type { Config } from "../shared/config.js";
import type { Env } from "../shared/env.js";
import { EnvTokenGitHubAppIdentity } from "./github-app-identity/env-token-github-app-identity.js";
import { FileTokenGitHubAppIdentity } from "./github-app-identity/file-token-github-app-identity.js";
import type { GitHubAppIdentity } from "./github-app-identity/github-app-identity.js";
import { KeyFileGitHubAppIdentity } from "./github-app-identity/key-file-github-app-identity.js";
import { IncompleteAppConfigError, MissingAppSlugError } from "./github-app-errors.js";
import { KeyFileGuard } from "./key-file-guard.js";
import { FileInstallationTokenCache } from "./installation-token-cache.js";

export type GitHubAppConfig = Pick<
  Config,
  "githubAppId" | "githubAppSlug" | "githubAppPrivateKeyPath" | "coAuthorName" | "coAuthorEmail"
>;
export type GitHubAppEnv = Pick<Env, "githubAppToken" | "githubAppTokenFile" | "githubAppSlug">;

const SourcePropsSchema = z.object({
  guard: z.instanceof(KeyFileGuard).optional(),
  cache: z.instanceof(FileInstallationTokenCache).optional(),
});
export type ConfiguredGitHubAppIdentitySourceProps = z.input<typeof SourcePropsSchema>;

/**
 * Decides, from config and environment, whether agents act as the app: token file, then env token,
 * then key, then none. The slug comes from config `githubAppSlug` first, else
 * `FLIGHT_RULES_GITHUB_APP_SLUG`; config wins even when a token is supplied.
 */
export class ConfiguredGitHubAppIdentitySource {
  private readonly props: z.output<typeof SourcePropsSchema>;

  constructor(props: ConfiguredGitHubAppIdentitySourceProps = {}) {
    this.props = SourcePropsSchema.parse(props);
  }

  resolve(config: GitHubAppConfig, env: GitHubAppEnv): GitHubAppIdentity | undefined {
    const coAuthor =
      config.coAuthorName !== undefined && config.coAuthorEmail !== undefined
        ? { name: config.coAuthorName, email: config.coAuthorEmail }
        : undefined;

    if (env.githubAppTokenFile !== undefined && env.githubAppTokenFile !== "") {
      const slug = this.suppliedTokenSlug(config, env);
      return new FileTokenGitHubAppIdentity({ tokenFile: env.githubAppTokenFile, slug, coAuthor });
    }

    if (env.githubAppToken !== undefined && env.githubAppToken !== "") {
      const slug = this.suppliedTokenSlug(config, env);
      return new EnvTokenGitHubAppIdentity({ token: env.githubAppToken, slug, coAuthor });
    }

    const { githubAppId, githubAppSlug, githubAppPrivateKeyPath } = config;
    const missing = [
      githubAppId === undefined ? "githubAppId" : undefined,
      githubAppSlug === undefined ? "githubAppSlug" : undefined,
      githubAppPrivateKeyPath === undefined ? "githubAppPrivateKeyPath" : undefined,
    ].filter((name): name is string => name !== undefined);
    if (missing.length === 3) return undefined;
    if (githubAppId === undefined || githubAppSlug === undefined || githubAppPrivateKeyPath === undefined) {
      throw new IncompleteAppConfigError(missing);
    }
    return new KeyFileGitHubAppIdentity({
      appId: githubAppId,
      slug: githubAppSlug,
      keyPath: githubAppPrivateKeyPath,
      coAuthor,
      ...(this.props.guard === undefined ? {} : { guard: this.props.guard }),
      ...(this.props.cache === undefined ? {} : { cache: this.props.cache }),
    });
  }

  private suppliedTokenSlug(config: GitHubAppConfig, env: GitHubAppEnv): string {
    const slug = config.githubAppSlug ?? env.githubAppSlug;
    if (slug === undefined || slug === "") throw new MissingAppSlugError();
    return slug;
  }
}
