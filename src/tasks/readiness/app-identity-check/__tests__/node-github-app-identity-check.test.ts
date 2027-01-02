import { generateKeyPairSync } from "node:crypto";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppNotInstalledError, TokenMintError } from "../../../../github-app/github-app-errors.js";
import type { CachedInstallationToken } from "../../../../github-app/installation-token.schema.js";
import { FlightRulesHome } from "../../../../shared/flight-rules-home/flight-rules-home.js";
import { EnvTokenGitHubAppIdentity } from "../../../../github-app/github-app-identity/env-token-github-app-identity.js";
import { FileTokenGitHubAppIdentity } from "../../../../github-app/github-app-identity/file-token-github-app-identity.js";
import { KeyFileGitHubAppIdentity } from "../../../../github-app/github-app-identity/key-file-github-app-identity.js";
import { requiredAppPermissions } from "../../../../github-app/required-app-permissions.js";
import type { GitHubAppIdentity } from "../../../../github-app/github-app-identity/github-app-identity.js";
import { FileInstallationTokenCache } from "../../../../github-app/installation-token-cache.js";
import { KeyFileGuard } from "../../../../github-app/key-file-guard.js";
import type { ReadinessCheck } from "../../readiness.schema.js";
import { NodeGitHubAppIdentityCheck } from "../node-github-app-identity-check.js";

const timeoutMs = 5000;

const jwt = "eyJhbGciOiJSUzI1NiJ9.eyJpc3MiOiIxMjMifQ.c2lnbmF0dXJlYnl0ZXM";

const world = {
  installation: "ok" as "ok" | "hang" | number,
  mint: "ok" as "ok" | "hang" | number,
  permissions: {} as Record<string, string>,
  repoRead: "ok" as "ok" | "hang" | number,
  requests: [] as string[],
};

const settle = async <T>(outcome: "ok" | "hang" | number, record: string, value: T, failure: (status: number) => Error): Promise<T> => {
  world.requests.push(record);
  if (outcome === "hang") return new Promise<never>(() => {});
  if (outcome !== "ok") throw failure(outcome);
  return value;
};

class FakeKeyIdentity extends KeyFileGitHubAppIdentity {
  override lookupInstallation(repo: string): Promise<number> {
    return settle(world.installation, "lookup", 77, (status) =>
      status === 404
        ? new AppNotInstalledError(repo)
        : new TokenMintError({ repo, status, cause: new Error("installation lookup failed") }),
    );
  }

  override mintFreshToken(repo: string): Promise<CachedInstallationToken> {
    return settle(
      world.mint,
      "mint",
      { token: "ghs_minted", expiresAt: new Date(Date.now() + 3600_000).toISOString(), permissions: world.permissions },
      (status) => new TokenMintError({ repo, status, cause: new Error(`rejected ghs_leakedtoken123 for ${jwt}`) }),
    );
  }
}

class FakeEnvTokenIdentity extends EnvTokenGitHubAppIdentity {
  override verifyRepositoryAccess(repo: string): Promise<void> {
    return settle(world.repoRead, "read", undefined, (status) =>
      status === 404 ? new AppNotInstalledError(repo) : Object.assign(new Error("denied"), { status }),
    );
  }
}

class FakeFileTokenIdentity extends FileTokenGitHubAppIdentity {
  override verifyRepositoryAccess(): Promise<void> {
    return settle(world.repoRead, "read", undefined, (status) => Object.assign(new Error("denied"), { status }));
  }
}

const pair = generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs1", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});

const everyPermission = (): Record<string, string> => Object.fromEntries(requiredAppPermissions.map((entry) => [entry.permission, entry.level]));

describe("NodeGitHubAppIdentityCheck", () => {
  let root: string;
  let keyPath: string;

  beforeEach(() => {
    world.installation = "ok";
    world.mint = "ok";
    world.permissions = everyPermission();
    world.repoRead = "ok";
    world.requests = [];
    root = mkdtempSync(join(tmpdir(), "fr-app-identity-check-"));
    keyPath = join(root, "app.pem");
    writeFileSync(keyPath, pair.privateKey);
    chmodSync(keyPath, 0o600);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const keyIdentity = () =>
    new FakeKeyIdentity({
      appId: 123,
      slug: "dash",
      keyPath,
      guard: new KeyFileGuard({ home: root }),
      cache: new FileInstallationTokenCache({
        flightRulesHome: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: join(root, "frh") }, home: root }),
      }),
    });
  const inspectKey = async () =>
    new NodeGitHubAppIdentityCheck({ identity: { kind: "app", app: keyIdentity() } }).inspect("acme/repo", { timeoutMs });
  const byName = (checks: ReadinessCheck[], name: string) => checks.find((check) => check.name === name);

  it("does nothing when the owner is acting", async () => {
    const check = new NodeGitHubAppIdentityCheck({ identity: { kind: "owner" } });
    expect(check.appLogin()).toBeUndefined();
    expect(await check.inspect("acme/repo", { timeoutMs })).toEqual([]);
    expect(world.requests).toEqual([]);
  });

  it("passes all four required checks for a healthy key identity", async () => {
    const checks = await inspectKey();
    expect(checks.map((check) => [check.name, check.ok, check.required])).toEqual([
      ["identity:key-mode", true, true],
      ["identity:token", true, true],
      ["identity:installation", true, true],
      ["identity:permissions", true, true],
    ]);
  });

  it.each([0o644, 0o640])("fails key-mode with chmod 600 as the remedy for mode %o", async (mode) => {
    chmodSync(keyPath, mode);
    const checks = await inspectKey();
    expect(byName(checks, "identity:key-mode")).toMatchObject({
      ok: false,
      required: true,
      remedy: `chmod 600 ${keyPath}`,
    });
    expect(checks.every((check) => check.required === true)).toBe(true);
    expect(checks.slice(1).every((check) => !check.ok)).toBe(true);
    expect(world.requests).toEqual([]);
  });

  it("accepts a 0400 key", async () => {
    chmodSync(keyPath, 0o400);
    expect(byName(await inspectKey(), "identity:key-mode")?.ok).toBe(true);
  });

  it("fails key-mode when the key is not a regular file", async () => {
    keyPath = root;
    const checks = await inspectKey();
    expect(byName(checks, "identity:key-mode")).toMatchObject({ ok: false, remedy: `chmod 600 ${root}` });
  });

  it("fails key-mode when the key is missing", async () => {
    rmSync(keyPath);
    expect(byName(await inspectKey(), "identity:key-mode")).toMatchObject({ ok: false, code: "CONFIGURATION" });
  });

  it("fails installation with PERMISSION_DENIED naming the repository on a 404", async () => {
    world.installation = 404;
    const checks = await inspectKey();
    expect(byName(checks, "identity:installation")).toMatchObject({
      ok: false,
      required: true,
      code: "PERMISSION_DENIED",
      detail: expect.stringContaining("acme/repo"),
    });
    expect(byName(checks, "identity:token")?.ok).toBe(false);
    expect(byName(checks, "identity:permissions")?.ok).toBe(false);
  });

  it("fails token with a redacted cause when minting fails", async () => {
    world.mint = 401;
    const checks = await inspectKey();
    const token = byName(checks, "identity:token");
    expect(token).toMatchObject({ ok: false, required: true, code: "AUTHENTICATION" });
    expect(token?.detail).toContain("HTTP 401");
    expect(token?.detail).toContain("[REDACTED]");
    expect(JSON.stringify(checks)).not.toContain("ghs_leakedtoken123");
    expect(JSON.stringify(checks)).not.toContain(jwt);
    expect(byName(checks, "identity:installation")?.ok).toBe(true);
  });

  it("reports a mint 503 as NETWORK without the clock remedy", async () => {
    world.mint = 503;
    const token = byName(await inspectKey(), "identity:token");
    expect(token).toMatchObject({ ok: false, code: "NETWORK" });
    expect(token?.remedy).not.toContain("clock");
  });

  it("keeps the app id and clock remedy for a mint 401", async () => {
    world.mint = 401;
    expect(byName(await inspectKey(), "identity:token")?.remedy).toContain("system clock");
  });

  it("fails every request with TIMEOUT instead of hanging", async () => {
    vi.useFakeTimers();
    try {
      world.installation = "hang";
      const pending = inspectKey();
      await vi.advanceTimersByTimeAsync(timeoutMs);
      const checks = await pending;
      expect(byName(checks, "identity:token")).toMatchObject({ ok: false, required: true, code: "TIMEOUT" });
      expect(checks.every((check) => check.ok === false || check.name === "identity:key-mode")).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails a mint that never answers with TIMEOUT", async () => {
    vi.useFakeTimers();
    try {
      world.mint = "hang";
      const pending = inspectKey();
      await vi.advanceTimersByTimeAsync(timeoutMs);
      const checks = await pending;
      expect(byName(checks, "identity:token")).toMatchObject({ ok: false, code: "TIMEOUT" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails token when the app cannot sign in to look up the installation", async () => {
    world.installation = 401;
    const checks = await inspectKey();
    expect(byName(checks, "identity:token")).toMatchObject({ ok: false, detail: expect.stringContaining("HTTP 401") });
  });

  it("names every missing or too-low permission in the required order", async () => {
    world.permissions = { ...everyPermission(), discussions: "read" };
    delete world.permissions["members"];
    const permissions = byName(await inspectKey(), "identity:permissions");
    expect(permissions).toMatchObject({
      ok: false,
      required: true,
      code: "PERMISSION_DENIED",
      detail: "missing: discussions:write, members:read",
    });
  });

  it("accepts a higher level than required", async () => {
    world.permissions = { ...everyPermission(), contents: "admin", checks: "write" };
    expect(byName(await inspectKey(), "identity:permissions")?.ok).toBe(true);
  });

  it("mints a fresh token each time rather than trusting a cached one", async () => {
    await inspectKey();
    await inspectKey();
    expect(world.requests.filter((request) => request === "mint").length).toBe(2);
  });

  describe("with FLIGHT_RULES_GITHUB_APP_TOKEN_FILE", () => {
    const inspectFile = async () =>
      new NodeGitHubAppIdentityCheck({
        identity: { kind: "app", app: new FakeFileTokenIdentity({ tokenFile: join(root, "token"), slug: "dash" }) },
      }).inspect("acme/repo", { timeoutMs });

    const writeTokenFile = (mode: number) => {
      writeFileSync(join(root, "token"), "ghs_filed");
      chmodSync(join(root, "token"), mode);
    };

    it("says the token came from the file and keeps permissions advisory", async () => {
      writeTokenFile(0o600);

      const checks = await inspectFile();

      expect(byName(checks, "identity:key-mode")).toMatchObject({ ok: true, required: false });
      expect(byName(checks, "identity:token")).toMatchObject({
        ok: true,
        detail: "read an installation token from FLIGHT_RULES_GITHUB_APP_TOKEN_FILE",
      });
      expect(byName(checks, "identity:installation")).toMatchObject({ ok: true, required: true });
      expect(byName(checks, "identity:permissions")).toMatchObject({ ok: true, required: false });
      expect(JSON.stringify(checks)).not.toContain("ghs_filed");
    });

    it.each([0o644, 0o640, 0o604])("reports a token file of mode %o without requiring a fix", async (mode) => {
      writeTokenFile(mode);

      const checks = await inspectFile();

      const fileMode = byName(checks, "identity:key-mode");
      expect(fileMode).toMatchObject({
        ok: false,
        required: false,
        code: "PERMISSION_DENIED",
        detail: expect.stringContaining("FLIGHT_RULES_GITHUB_APP_TOKEN_FILE"),
        remedy: expect.stringContaining("chmod 600"),
      });
      expect(JSON.stringify(checks)).not.toContain("ghs_filed");
      expect(JSON.stringify(checks)).not.toContain(root);
      expect(byName(checks, "identity:token")?.ok).toBe(true);
    });

    it.each([0o600, 0o400])("accepts a token file of mode %o", async (mode) => {
      writeTokenFile(mode);

      expect(byName(await inspectFile(), "identity:key-mode")).toMatchObject({ ok: true, required: false });
    });

    it("fails token and reads nothing from GitHub when the file is missing", async () => {
      const checks = await inspectFile();

      expect(byName(checks, "identity:token")).toMatchObject({
        ok: false,
        required: true,
        code: "CONFIGURATION",
        detail: expect.stringContaining("FLIGHT_RULES_GITHUB_APP_TOKEN_FILE"),
      });
      expect(byName(checks, "identity:installation")?.ok).toBe(false);
      expect(world.requests).toEqual([]);
    });

    it("asks for the file to be refreshed when GitHub rejects the token", async () => {
      writeFileSync(join(root, "token"), "ghs_filed");
      world.repoRead = 401;

      expect(byName(await inspectFile(), "identity:installation")).toMatchObject({
        ok: false,
        code: "AUTHENTICATION",
        remedy: expect.stringContaining("Refresh FLIGHT_RULES_GITHUB_APP_TOKEN_FILE"),
      });
    });
  });

  describe("with FLIGHT_RULES_GITHUB_APP_TOKEN", () => {
    const inspectToken = async () =>
      new NodeGitHubAppIdentityCheck({
        identity: { kind: "app", app: new FakeEnvTokenIdentity({ token: "ghs_supplied", slug: "dash" }) },
      }).inspect("acme/repo", { timeoutMs });

    it("skips key-mode, reads the repository and does not require permissions", async () => {
      const checks = await inspectToken();
      expect(byName(checks, "identity:key-mode")).toMatchObject({ ok: true, required: false });
      expect(byName(checks, "identity:installation")).toMatchObject({ ok: true, required: true });
      expect(byName(checks, "identity:permissions")).toMatchObject({
        ok: true,
        required: false,
        detail: expect.stringContaining("cannot list its permissions"),
      });
      expect(world.requests).toEqual(["read"]);
    });

    it("fails installation naming the repository when the token cannot read it", async () => {
      world.repoRead = 404;
      expect(byName(await inspectToken(), "identity:installation")).toMatchObject({
        ok: false,
        code: "PERMISSION_DENIED",
        detail: expect.stringContaining("acme/repo"),
      });
    });

    it("reports a repository read 503 as NETWORK", async () => {
      world.repoRead = 503;
      expect(byName(await inspectToken(), "identity:installation")).toMatchObject({ ok: false, code: "NETWORK" });
    });

    it("fails with TIMEOUT when the repository read never answers", async () => {
      vi.useFakeTimers();
      try {
        world.repoRead = "hang";
        const pending = inspectToken();
        await vi.advanceTimersByTimeAsync(timeoutMs);
        expect(byName(await pending, "identity:installation")).toMatchObject({ ok: false, code: "TIMEOUT" });
      } finally {
        vi.useRealTimers();
      }
    });

    it("tells the user to refresh FLIGHT_RULES_GITHUB_APP_TOKEN when GitHub rejects it", async () => {
      world.repoRead = 401;
      const installation = byName(await inspectToken(), "identity:installation");
      expect(installation).toMatchObject({ ok: false, required: true, code: "AUTHENTICATION" });
      expect(installation?.remedy).toContain("FLIGHT_RULES_GITHUB_APP_TOKEN");
      expect(installation?.remedy).not.toContain("first failing identity check");
    });

    it("never prints the supplied token", async () => {
      world.repoRead = 401;
      expect(JSON.stringify(await inspectToken())).not.toContain("ghs_supplied");
    });
  });

  it("fails once for an identity kind it does not support", async () => {
    const stub: GitHubAppIdentity = {
      login: "stub[bot]",
      installationToken: async () => "ghs_stub",
      evict: () => {},
      botUserId: async () => 1,
      commitIdentity: async () => ({ name: "stub", email: "stub@example.test" }),
      coAuthor: () => undefined,
    };
    const checks = await new NodeGitHubAppIdentityCheck({ identity: { kind: "app", app: stub } }).inspect("acme/repo", {
      timeoutMs,
    });
    expect(checks).toHaveLength(1);
    expect(checks[0]).toMatchObject({ name: "identity:token", ok: false, required: true });
    expect(checks[0]?.detail).toContain("does not support");
    expect(JSON.stringify(checks)).not.toContain("FLIGHT_RULES_GITHUB_APP_TOKEN");
    expect(world.requests).toEqual([]);
  });
});
