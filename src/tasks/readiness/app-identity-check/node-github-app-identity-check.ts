import type { ActingIdentity } from "../../../github-app/acting-identity.schema.js";
import { AppIdentityCheckPropsSchema, type AppIdentityCheckProps } from "./app-identity-check.schema.js";
import type { GitHubAppIdentityCheck, IdentityInspectOptions } from "./github-app-identity-check.js";
import { EnvTokenGitHubAppIdentity } from "../../../github-app/github-app-identity/env-token-github-app-identity.js";
import { FileTokenGitHubAppIdentity } from "../../../github-app/github-app-identity/file-token-github-app-identity.js";
import { KeyFileGitHubAppIdentity } from "../../../github-app/github-app-identity/key-file-github-app-identity.js";
import {
  AppNotInstalledError,
  KeyFileMissingError,
  KeyFileModeError,
  TokenFileModeError,
  TokenMintError,
} from "../../../github-app/github-app-errors.js";
import type { CachedInstallationToken } from "../../../github-app/installation-token.schema.js";
import { RedactedProbeDiagnostics } from "../probe-diagnostics.js";
import type { ReadinessCheck } from "../readiness.schema.js";
import { requiredAppPermissions } from "../../../github-app/required-app-permissions.js";

const guideRemedy = "see flight-rules doc github-app-identity";
const permissionRanks: Readonly<Record<string, number>> = { read: 1, write: 2, admin: 3 };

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

  appLogin(): string | undefined {
    return this.identity.kind === "app" ? this.identity.app.login : undefined;
  }

  async inspect(repo: string, options: IdentityInspectOptions): Promise<ReadinessCheck[]> {
    if (this.identity.kind !== "app") return [];
    const { app } = this.identity;
    if (app instanceof KeyFileGitHubAppIdentity) return this.inspectKey(app, repo, options.timeoutMs);
    if (app instanceof EnvTokenGitHubAppIdentity) return this.inspectEnvToken(app, repo, options.timeoutMs);
    if (app instanceof FileTokenGitHubAppIdentity) return this.inspectFileToken(app, repo, options.timeoutMs);
    return [
      {
        name: "identity:token",
        ok: false,
        required: true,
        code: "CONFIGURATION",
        detail: "check does not support this GitHub App identity kind",
        remedy: `Use a private key or a supplied installation token (${guideRemedy}).`,
      },
    ];
  }

  private async bounded<T>(timeoutMs: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new DOMException("GitHub request timed out", "TimeoutError")),
      timeoutMs,
    );
    try {
      return await Promise.race([
        run(controller.signal),
        new Promise<never>((_, reject) =>
          controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true }),
        ),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async inspectKey(app: KeyFileGitHubAppIdentity, repo: string, timeoutMs: number): Promise<ReadinessCheck[]> {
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

    const installation = await this.lookup(app, repo, timeoutMs);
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
      const token = this.tokenFailure(installation.error, repo);
      return [
        keyMode,
        token,
        this.failed("identity:installation", reason, token.code ?? "UNKNOWN"),
        this.failed("identity:permissions", reason, token.code ?? "UNKNOWN"),
      ];
    }

    const installed: ReadinessCheck = {
      name: "identity:installation",
      ok: true,
      required: true,
      detail: `the app is installed on ${repo}`,
    };
    try {
      const minted = await this.bounded(timeoutMs, (signal) => app.mintFreshToken(repo, signal));
      return [
        keyMode,
        { name: "identity:token", ok: true, required: true, detail: `minted an installation token for ${repo}` },
        installed,
        this.permissions(minted),
      ];
    } catch (error) {
      const token = this.tokenFailure(error, repo);
      return [
        keyMode,
        token,
        installed,
        this.failed("identity:permissions", "skipped - no token could be minted", token.code ?? "UNKNOWN"),
      ];
    }
  }

  private async inspectEnvToken(
    app: EnvTokenGitHubAppIdentity,
    repo: string,
    timeoutMs: number,
  ): Promise<ReadinessCheck[]> {
    return [
      this.keyNeverRead("FLIGHT_RULES_GITHUB_APP_TOKEN"),
      {
        name: "identity:token",
        ok: true,
        required: true,
        detail: "using the installation token from FLIGHT_RULES_GITHUB_APP_TOKEN",
      },
      await this.suppliedTokenReadsRepository(app, "FLIGHT_RULES_GITHUB_APP_TOKEN", repo, timeoutMs),
      this.permissionsUnlisted(),
    ];
  }

  private async inspectFileToken(
    app: FileTokenGitHubAppIdentity,
    repo: string,
    timeoutMs: number,
  ): Promise<ReadinessCheck[]> {
    try {
      await app.installationToken();
    } catch (error) {
      const reason = "skipped - no installation token could be read";
      return [
        this.keyNeverRead("FLIGHT_RULES_GITHUB_APP_TOKEN_FILE"),
        {
          ...this.failed("identity:token", this.diagnostics.redact(String(error)), "CONFIGURATION"),
          remedy: `Point FLIGHT_RULES_GITHUB_APP_TOKEN_FILE at a readable file holding the installation token (${guideRemedy}).`,
        },
        this.failed("identity:installation", reason, "CONFIGURATION"),
        this.permissionsUnlisted(),
      ];
    }

    return [
      await this.tokenFileMode(app),
      {
        name: "identity:token",
        ok: true,
        required: true,
        detail: "read an installation token from FLIGHT_RULES_GITHUB_APP_TOKEN_FILE",
      },
      await this.suppliedTokenReadsRepository(app, "FLIGHT_RULES_GITHUB_APP_TOKEN_FILE", repo, timeoutMs),
      this.permissionsUnlisted(),
    ];
  }

  /** Advisory, because whoever supplies the token owns the file. */
  private async tokenFileMode(app: FileTokenGitHubAppIdentity): Promise<ReadinessCheck> {
    try {
      await app.verifyTokenFileMode();
      return {
        name: "identity:key-mode",
        ok: true,
        required: false,
        detail: "the installation token file is accessible only to its owner; the private key is never read",
      };
    } catch (error) {
      if (error instanceof TokenFileModeError) {
        return {
          name: "identity:key-mode",
          ok: false,
          required: false,
          code: "PERMISSION_DENIED",
          detail: error.message,
          remedy: `Run chmod 600 on the file named by FLIGHT_RULES_GITHUB_APP_TOKEN_FILE (${guideRemedy}).`,
        };
      }
      return this.diagnostics.failure("identity:key-mode", error, false, "CONFIGURATION");
    }
  }

  private keyNeverRead(variable: string): ReadinessCheck {
    return {
      name: "identity:key-mode",
      ok: true,
      required: false,
      code: "SKIPPED",
      detail: `skipped - ${variable} is set, so the private key is never read`,
    };
  }

  private permissionsUnlisted(): ReadinessCheck {
    return {
      name: "identity:permissions",
      ok: true,
      required: false,
      code: "SKIPPED",
      detail: "a supplied token cannot list its permissions, so they are not checked",
    };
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
    timeoutMs: number,
  ): Promise<{ kind: "found" } | { kind: "not-installed"; error: Error } | { kind: "failed"; error: unknown }> {
    try {
      await this.bounded(timeoutMs, (signal) => app.lookupInstallation(repo, signal));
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

  private tokenFailure(error: unknown, repo: string): ReadinessCheck {
    const cause = error instanceof TokenMintError && error.cause instanceof Error ? `: ${error.cause.message}` : "";
    const message = error instanceof Error ? error.message : String(error);
    const classified = this.diagnostics.failure("identity:token", error, true);
    return {
      name: "identity:token",
      ok: false,
      required: true,
      code: classified.code ?? "UNKNOWN",
      detail: this.diagnostics.redact(`${message}${cause}`),
      remedy: this.remedyFor(classified, repo),
    };
  }

  private remedyFor(classified: ReadinessCheck, repo: string): string | undefined {
    if (classified.code === "AUTHENTICATION") {
      return `Check that githubAppId and the private key belong to the same app and the system clock is correct (${guideRemedy}).`;
    }
    if (classified.code === "PERMISSION_DENIED") {
      return `Install the GitHub App on ${repo} and accept its permissions (${guideRemedy}).`;
    }
    return classified.remedy;
  }

  private permissions(minted: CachedInstallationToken): ReadinessCheck {
    const missing = requiredAppPermissions
      .filter((entry) => (permissionRanks[minted.permissions[entry.permission] ?? ""] ?? 0) < (permissionRanks[entry.level] ?? 0))
      .map((entry) => `${entry.permission}:${entry.level}`);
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

  private async suppliedTokenReadsRepository(
    app: EnvTokenGitHubAppIdentity | FileTokenGitHubAppIdentity,
    variable: string,
    repo: string,
    timeoutMs: number,
  ): Promise<ReadinessCheck> {
    try {
      await this.bounded(timeoutMs, (signal) => app.verifyRepositoryAccess(repo, signal));
      return {
        name: "identity:installation",
        ok: true,
        required: true,
        detail: `the supplied token can read ${repo}`,
      };
    } catch (error) {
      const classified = this.diagnostics.failure("identity:installation", error, true);
      if (classified.code === "AUTHENTICATION") {
        return {
          name: "identity:installation",
          ok: false,
          required: true,
          code: "AUTHENTICATION",
          detail: "the supplied token was rejected by GitHub; it may have expired or been revoked",
          remedy: `Refresh ${variable}; installation tokens expire after an hour (${guideRemedy}).`,
        };
      }
      if (error instanceof AppNotInstalledError || classified.code === "PERMISSION_DENIED") {
        return {
          name: "identity:installation",
          ok: false,
          required: true,
          code: "PERMISSION_DENIED",
          detail: `the supplied token cannot read ${repo}`,
          remedy: `Install the GitHub App on ${repo} and request a token for that installation (${guideRemedy}).`,
        };
      }
      return classified;
    }
  }

  private failed(name: string, detail: string, code: string): ReadinessCheck {
    return { name, ok: false, required: true, code, detail, remedy: `Fix the first failing identity check (${guideRemedy}).` };
  }
}
