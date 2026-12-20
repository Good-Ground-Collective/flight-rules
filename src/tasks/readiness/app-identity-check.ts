import { Octokit } from "@octokit/rest";
import { z } from "zod";
import type { ActingIdentity } from "../../github-app/acting-identity.schema.js";
import { KeyFileGitHubAppIdentity } from "../../github-app/github-app-identity/key-file-github-app-identity.js";
import {
  AppNotInstalledError,
  KeyFileMissingError,
  KeyFileModeError,
  TokenMintError,
} from "../../github-app/github-app-errors.js";
import type { CachedInstallationToken } from "../../github-app/installation-token.schema.js";
import { RepositorySlugSchema } from "../../git/repository/repository-slug.schema.js";
import { RedactedProbeDiagnostics } from "./probe-diagnostics.js";
import type { ReadinessCheck } from "./readiness.schema.js";
import { requiredAppPermissions } from "./required-app-permissions.js";

const guideRemedy = "see flight-rules doc github-app-identity";
const permissionRanks: Readonly<Record<string, number>> = { read: 1, write: 2, admin: 3 };

const AppIdentityCheckPropsSchema = z.object({
  identity: z.custom<ActingIdentity>((value) => typeof value === "object" && value !== null),
});
export type AppIdentityCheckProps = z.input<typeof AppIdentityCheckPropsSchema>;

/** Confirms the GitHub App identity agents act as can sign in, reach the repository and do the work. */
export interface GitHubAppIdentityCheck {
  /** True when commands act as the app, which replaces the owner's token and push probes. */
  actingAsApp(): boolean;
  /** Empty when the owner is acting. `repo` is `owner/name`. */
  inspect(repo: string): Promise<ReadinessCheck[]>;
}

/**
 * Walks the app identity from key file to granted permissions, one check per step.
 * A step that cannot run because an earlier one failed is reported as failed with the reason,
 * so the first failure in the list is the one to fix.
 */
export class NodeGitHubAppIdentityCheck implements GitHubAppIdentityCheck {
  private readonly identity: ActingIdentity;
  private readonly diagnostics = new RedactedProbeDiagnostics({ env: {} });

  constructor(props: AppIdentityCheckProps) {
    this.identity = AppIdentityCheckPropsSchema.parse(props).identity;
  }

  actingAsApp(): boolean {
    return this.identity.kind === "app";
  }

  async inspect(repo: string): Promise<ReadinessCheck[]> {
    if (this.identity.kind !== "app") return [];
    const { app } = this.identity;
    if (app instanceof KeyFileGitHubAppIdentity) return this.inspectKey(app, repo);
    return this.inspectSuppliedToken(await app.installationToken(repo), repo);
  }

  private async inspectKey(app: KeyFileGitHubAppIdentity, repo: string): Promise<ReadinessCheck[]> {
    const keyMode = this.keyMode(app);
    if (!keyMode.ok) {
      const reason = "skipped - the private key file is not usable";
      return [
        keyMode,
        this.failed("identity:token", reason, "CONFIGURATION"),
        this.failed("identity:installation", reason, "CONFIGURATION"),
        this.failed("identity:permissions", reason, "CONFIGURATION"),
      ];
    }

    const installation = await this.lookup(app, repo);
    if (installation.kind === "not-installed") {
      return [
        keyMode,
        this.failed("identity:token", `skipped - the app is not installed on ${repo}`, "PERMISSION_DENIED"),
        this.notInstalled(installation.error, repo),
        this.failed("identity:permissions", "skipped - no token could be minted", "PERMISSION_DENIED"),
      ];
    }
    if (installation.kind === "failed") {
      const reason = "skipped - the app could not sign in to GitHub";
      return [
        keyMode,
        this.tokenFailure(installation.error),
        this.failed("identity:installation", reason, "AUTHENTICATION"),
        this.failed("identity:permissions", reason, "AUTHENTICATION"),
      ];
    }

    const installed: ReadinessCheck = {
      name: "identity:installation",
      ok: true,
      required: true,
      detail: `the app is installed on ${repo}`,
    };
    try {
      const minted = await app.mintFreshToken(repo);
      return [
        keyMode,
        { name: "identity:token", ok: true, required: true, detail: `minted an installation token for ${repo}` },
        installed,
        this.permissions(minted),
      ];
    } catch (error) {
      return [
        keyMode,
        this.tokenFailure(error),
        installed,
        this.failed("identity:permissions", "skipped - no token could be minted", "AUTHENTICATION"),
      ];
    }
  }

  private async inspectSuppliedToken(token: string, repo: string): Promise<ReadinessCheck[]> {
    return [
      {
        name: "identity:key-mode",
        ok: true,
        required: false,
        code: "SKIPPED",
        detail: "skipped - FLIGHT_RULES_GITHUB_APP_TOKEN is set, so the private key is never read",
      },
      {
        name: "identity:token",
        ok: true,
        required: true,
        detail: "using the installation token from FLIGHT_RULES_GITHUB_APP_TOKEN",
      },
      await this.suppliedTokenReadsRepository(token, repo),
      {
        name: "identity:permissions",
        ok: true,
        required: false,
        code: "SKIPPED",
        detail: "a supplied token cannot list its permissions, so they are not checked",
      },
    ];
  }

  private keyMode(app: KeyFileGitHubAppIdentity): ReadinessCheck {
    try {
      app.verifyKeyFile();
      return {
        name: "identity:key-mode",
        ok: true,
        required: true,
        detail: "the private key is a regular file with mode 600 or 400",
      };
    } catch (error) {
      if (error instanceof KeyFileModeError) {
        return {
          name: "identity:key-mode",
          ok: false,
          required: true,
          code: "PERMISSION_DENIED",
          detail: this.diagnostics.redact(error.message),
          remedy: `chmod 600 ${error.path}`,
        };
      }
      if (error instanceof KeyFileMissingError) {
        return {
          name: "identity:key-mode",
          ok: false,
          required: true,
          code: "CONFIGURATION",
          detail: this.diagnostics.redact(error.message),
          remedy: `Point githubAppPrivateKeyPath at the downloaded .pem file (${guideRemedy}).`,
        };
      }
      return { ...this.diagnostics.failure("identity:key-mode", error, true, "CONFIGURATION"), required: true };
    }
  }

  private async lookup(
    app: KeyFileGitHubAppIdentity,
    repo: string,
  ): Promise<{ kind: "found" } | { kind: "not-installed"; error: Error } | { kind: "failed"; error: unknown }> {
    try {
      await app.lookupInstallation(repo);
      return { kind: "found" };
    } catch (error) {
      if (error instanceof AppNotInstalledError) return { kind: "not-installed", error };
      return { kind: "failed", error };
    }
  }

  private notInstalled(error: Error, repo: string): ReadinessCheck {
    return {
      name: "identity:installation",
      ok: false,
      required: true,
      code: "PERMISSION_DENIED",
      detail: this.diagnostics.redact(error.message),
      remedy: `Install the GitHub App on ${repo} (${guideRemedy}).`,
    };
  }

  private tokenFailure(error: unknown): ReadinessCheck {
    const cause = error instanceof TokenMintError && error.cause instanceof Error ? `: ${error.cause.message}` : "";
    const message = error instanceof Error ? error.message : String(error);
    return {
      name: "identity:token",
      ok: false,
      required: true,
      code: "AUTHENTICATION",
      detail: this.diagnostics.redact(`${message}${cause}`),
      remedy: `Check that githubAppId and the private key belong to the same app and the system clock is correct (${guideRemedy}).`,
    };
  }

  private permissions(minted: CachedInstallationToken): ReadinessCheck {
    const missing = Object.entries(requiredAppPermissions)
      .filter(([name, level]) => (permissionRanks[minted.permissions[name] ?? ""] ?? 0) < (permissionRanks[level] ?? 0))
      .map(([name, level]) => `${name}:${level}`);
    if (missing.length === 0) {
      return {
        name: "identity:permissions",
        ok: true,
        required: true,
        detail: "the app holds every required permission",
      };
    }
    return {
      name: "identity:permissions",
      ok: false,
      required: true,
      code: "PERMISSION_DENIED",
      detail: `missing: ${missing.join(", ")}`,
      remedy: `Grant these permissions in the app's settings and accept the update on the installation (${guideRemedy}).`,
    };
  }

  private async suppliedTokenReadsRepository(token: string, repo: string): Promise<ReadinessCheck> {
    const slug = RepositorySlugSchema.safeParse(repo);
    const [owner = "", name = ""] = slug.success ? slug.data.split("/") : [];
    try {
      await new Octokit({ auth: token }).request("GET /repos/{owner}/{repo}", { owner, repo: name });
      return {
        name: "identity:installation",
        ok: true,
        required: true,
        detail: `the supplied token can read ${repo}`,
      };
    } catch (error) {
      const status = z.object({ status: z.number() }).safeParse(error);
      if (status.success && status.data.status === 401) {
        return this.failed("identity:installation", "the supplied token was rejected by GitHub", "AUTHENTICATION");
      }
      return {
        name: "identity:installation",
        ok: false,
        required: true,
        code: "PERMISSION_DENIED",
        detail: `the supplied token cannot read ${repo}`,
        remedy: `Install the GitHub App on ${repo} and request a token for that installation (${guideRemedy}).`,
      };
    }
  }

  private failed(name: string, detail: string, code: string): ReadinessCheck {
    return { name, ok: false, required: true, code, detail, remedy: `Fix the first failing identity check (${guideRemedy}).` };
  }
}
