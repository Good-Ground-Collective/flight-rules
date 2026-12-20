import { generateKeyPairSync } from "node:crypto";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlightRulesHome } from "../../../../shared/flight-rules-home/flight-rules-home.js";
import { EnvTokenGitHubAppIdentity } from "../../../../github-app/github-app-identity/env-token-github-app-identity.js";
import { KeyFileGitHubAppIdentity } from "../../../../github-app/github-app-identity/key-file-github-app-identity.js";
import { FileInstallationTokenCache } from "../../../../github-app/installation-token-cache.js";
import { KeyFileGuard } from "../../../../github-app/key-file-guard.js";
import type { ReadinessCheck } from "../../readiness.schema.js";
import { NodeGitHubAppIdentityCheck } from "../node-github-app-identity-check.js";
import { requiredAppPermissions } from "../required-app-permissions.js";

const world = {
  installationStatus: undefined as number | undefined,
  mintStatus: undefined as number | undefined,
  permissions: {} as Record<string, string>,
  repoReadStatus: undefined as number | undefined,
  requests: [] as { route: string; auth: unknown }[],
};

vi.mock("@octokit/rest", () => ({
  Octokit: vi.fn().mockImplementation(function (options: { auth?: string }) {
    return {
      request: vi.fn(async (route: string) => {
        world.requests.push({ route, auth: options.auth });
        if (route === "GET /repos/{owner}/{repo}/installation") {
          if (world.installationStatus !== undefined)
            throw Object.assign(new Error("installation lookup failed"), { status: world.installationStatus });
          return { data: { id: 77 } };
        }
        if (route === "POST /app/installations/{installation_id}/access_tokens") {
          if (world.mintStatus !== undefined)
            throw Object.assign(new Error(`rejected ghs_leakedtoken123 for ${options.auth ?? ""}`), {
              status: world.mintStatus,
            });
          return {
            data: {
              token: "ghs_minted",
              expires_at: new Date(Date.now() + 3600_000).toISOString(),
              permissions: world.permissions,
            },
          };
        }
        if (route === "GET /repos/{owner}/{repo}") {
          if (world.repoReadStatus !== undefined)
            throw Object.assign(new Error("denied"), { status: world.repoReadStatus });
          return { data: { id: 1 } };
        }
        throw new Error(`unexpected ${route}`);
      }),
    };
  }),
}));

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
    world.installationStatus = undefined;
    world.mintStatus = undefined;
    world.permissions = everyPermission();
    world.repoReadStatus = undefined;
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
    new KeyFileGitHubAppIdentity({
      appId: 123,
      slug: "dash",
      keyPath,
      guard: new KeyFileGuard({ home: root }),
      cache: new FileInstallationTokenCache({
        flightRulesHome: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: join(root, "frh") }, home: root }),
      }),
    });
  const inspectKey = async () =>
    new NodeGitHubAppIdentityCheck({ identity: { kind: "app", app: keyIdentity() } }).inspect("acme/repo");
  const byName = (checks: ReadinessCheck[], name: string) => checks.find((check) => check.name === name);

  it("does nothing when the owner is acting", async () => {
    const check = new NodeGitHubAppIdentityCheck({ identity: { kind: "owner" } });
    expect(check.actingAsApp()).toBe(false);
    expect(await check.inspect("acme/repo")).toEqual([]);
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
    world.installationStatus = 404;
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
    world.mintStatus = 401;
    const checks = await inspectKey();
    const token = byName(checks, "identity:token");
    expect(token).toMatchObject({ ok: false, required: true, code: "AUTHENTICATION" });
    expect(token?.detail).toContain("HTTP 401");
    expect(token?.detail).toContain("[REDACTED]");
    expect(JSON.stringify(checks)).not.toContain("ghs_leakedtoken123");
    expect(byName(checks, "identity:installation")?.ok).toBe(true);
  });

  it("fails token when the app cannot sign in to look up the installation", async () => {
    world.installationStatus = 401;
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
    expect(world.requests.filter((request) => request.route.startsWith("POST")).length).toBe(2);
  });

  describe("with FLIGHT_RULES_GITHUB_APP_TOKEN", () => {
    const inspectToken = async () =>
      new NodeGitHubAppIdentityCheck({
        identity: { kind: "app", app: new EnvTokenGitHubAppIdentity({ token: "ghs_supplied", slug: "dash" }) },
      }).inspect("acme/repo");

    it("skips key-mode, reads the repository and does not require permissions", async () => {
      const checks = await inspectToken();
      expect(byName(checks, "identity:key-mode")).toMatchObject({ ok: true, required: false });
      expect(byName(checks, "identity:installation")).toMatchObject({ ok: true, required: true });
      expect(byName(checks, "identity:permissions")).toMatchObject({
        ok: true,
        required: false,
        detail: expect.stringContaining("cannot list its permissions"),
      });
      expect(world.requests).toEqual([{ route: "GET /repos/{owner}/{repo}", auth: "ghs_supplied" }]);
    });

    it("fails installation naming the repository when the token cannot read it", async () => {
      world.repoReadStatus = 404;
      expect(byName(await inspectToken(), "identity:installation")).toMatchObject({
        ok: false,
        code: "PERMISSION_DENIED",
        detail: expect.stringContaining("acme/repo"),
      });
    });

    it("never prints the supplied token", async () => {
      world.repoReadStatus = 401;
      const checks = await inspectToken();
      expect(byName(checks, "identity:installation")).toMatchObject({ ok: false, code: "AUTHENTICATION" });
      expect(JSON.stringify(checks)).not.toContain("ghs_supplied");
    });
  });
});
