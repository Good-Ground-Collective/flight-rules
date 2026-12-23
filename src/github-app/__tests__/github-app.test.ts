import { createVerify, generateKeyPairSync } from "node:crypto";
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlightRulesHome } from "../../shared/flight-rules-home/flight-rules-home.js";
import { AppNotInstalledError, InvalidRepositoryError, TokenMintError } from "../github-app-errors.js";
import { RsaAppJwt } from "../app-jwt.js";
import { ConfiguredGitHubAppIdentitySource } from "../github-app-identity-source.js";
import { KeyFileGitHubAppIdentity } from "../github-app-identity/key-file-github-app-identity.js";
import { FileInstallationTokenCache } from "../installation-token-cache.js";
import { KeyFileGuard } from "../key-file-guard.js";

const calls: { route: string; auth: unknown }[] = [];
let mintCount = 0;
let expiresIn = 3600_000;
let mintStatus: number | undefined;

vi.mock("@octokit/rest", () => ({
  Octokit: vi.fn().mockImplementation(function (options: { auth?: string }) {
    return {
      request: vi.fn(async (route: string, params: Record<string, unknown>) => {
        calls.push({ route, auth: options.auth });
        if (route === "GET /repos/{owner}/{repo}/installation") {
          if (params["repo"] === "missing") throw Object.assign(new Error("nf"), { status: 404 });
          return { data: { id: 77 } };
        }
        if (route === "POST /app/installations/{installation_id}/access_tokens") {
          if (mintStatus !== undefined) throw Object.assign(new Error("mint failed"), { status: mintStatus });
          mintCount += 1;
          return {
            data: {
              token: `ghs_token_${mintCount}`,
              expires_at: new Date(Date.now() + expiresIn).toISOString(),
              permissions: { contents: "write" },
            },
          };
        }
        if (route === "GET /users/{username}") {
          return { data: { id: 4242, login: params["username"] } };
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

describe("github-app", () => {
  let root: string;
  let keyPath: string;
  let cache: FileInstallationTokenCache;

  beforeEach(() => {
    calls.length = 0;
    mintCount = 0;
    expiresIn = 3600_000;
    mintStatus = undefined;
    root = mkdtempSync(join(tmpdir(), "fr-github-app-"));
    keyPath = join(root, "app.pem");
    writeFileSync(keyPath, pair.privateKey);
    chmodSync(keyPath, 0o600);
    cache = new FileInstallationTokenCache({
      flightRulesHome: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: join(root, "frh") }, home: root }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    rmSync(root, { recursive: true, force: true });
  });

  const identity = () =>
    new KeyFileGitHubAppIdentity({
      appId: 123,
      slug: "dash",
      keyPath,
      cache,
      guard: new KeyFileGuard({ home: root }),
    });

  describe("KeyFileGuard", () => {
    it.each([0o600, 0o400])("accepts mode %o", (mode) => {
      chmodSync(keyPath, mode);
      expect(new KeyFileGuard({ home: root }).read(keyPath)).toBe(pair.privateKey);
    });

    it("refuses a loose mode naming the path and chmod 600, without the key", () => {
      chmodSync(keyPath, 0o644);
      let message = "";
      try {
        new KeyFileGuard({ home: root }).read(keyPath);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain(keyPath);
      expect(message).toContain("chmod 600");
      expect(message).not.toContain("PRIVATE KEY");
    });

    it("refuses a directory", () => {
      expect(() => new KeyFileGuard({ home: root }).read(root)).toThrow(/regular file/);
    });

    it("expands a leading tilde", () => {
      expect(new KeyFileGuard({ home: root }).read("~/app.pem")).toBe(pair.privateKey);
    });
  });

  describe("RsaAppJwt", () => {
    it("signs an RS256 token that verifies with the public key", () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
      const now = Math.floor(Date.now() / 1000);
      const jwt = new RsaAppJwt().sign(123, pair.privateKey);
      const [header, payload, signature] = jwt.split(".") as [string, string, string];
      expect(JSON.parse(Buffer.from(header, "base64url").toString())).toMatchObject({ alg: "RS256" });
      const verified = createVerify("RSA-SHA256")
        .update(`${header}.${payload}`)
        .verify(pair.publicKey, Buffer.from(signature, "base64url"));
      expect(verified).toBe(true);
      const claims = JSON.parse(Buffer.from(payload, "base64url").toString()) as Record<string, unknown>;
      expect(claims["iss"]).toBe("123");
      expect(claims["iat"]).toBe(now - 60);
      expect(claims["exp"]).toBe(now + 540);
    });
  });

  describe("KeyFileGitHubAppIdentity", () => {
    it("makes no call on construction", () => {
      identity();
      expect(calls).toEqual([]);
    });

    it("looks up the installation, mints with the JWT and caches at 0600 in a 0700 folder", async () => {
      const token = await identity().installationToken("acme/proj");
      expect(token).toBe("ghs_token_1");
      expect(calls.map((c) => c.route)).toEqual([
        "GET /repos/{owner}/{repo}/installation",
        "POST /app/installations/{installation_id}/access_tokens",
      ]);
      expect(calls.every((c) => typeof c.auth === "string" && c.auth.split(".").length === 3)).toBe(true);
      const folder = join(root, "frh", "github-app", "123");
      const file = join(folder, "77.json");
      expect(statSync(file).mode & 0o777).toBe(0o600);
      expect(statSync(folder).mode & 0o777).toBe(0o700);
      expect(readdirSync(folder).some((name) => name.endsWith(".tmp"))).toBe(false);
    });

    it("reuses a token with more than five minutes left and skips the lookup", async () => {
      await identity().installationToken("acme/proj");
      calls.length = 0;
      expect(await identity().installationToken("acme/proj")).toBe("ghs_token_1");
      expect(calls).toEqual([]);
    });

    it("mints again within five minutes of expiry", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
      await identity().installationToken("acme/proj");
      vi.setSystemTime(new Date(Date.now() + 3600_000 - 4 * 60_000));
      expect(await identity().installationToken("acme/proj")).toBe("ghs_token_2");
    });

    it("evicts then mints a fresh token", async () => {
      const app = identity();
      await app.installationToken("acme/proj");
      app.evict("acme/proj");
      expect(await app.installationToken("acme/proj")).toBe("ghs_token_2");
    });

    it("names the repo when the app is not installed", async () => {
      await expect(identity().installationToken("acme/missing")).rejects.toThrow(/acme\/missing/);
    });

    it("rejects a malformed repo before any cache read or network call", async () => {
      await expect(identity().installationToken("acme")).rejects.toBeInstanceOf(InvalidRepositoryError);
      await expect(identity().installationToken("acme")).rejects.toThrow(/owner\/repo/);
      await expect(identity().installationToken("acme/proj/extra")).rejects.toThrow(/owner\/repo/);
      await expect(identity().installationToken("acme")).rejects.not.toBeInstanceOf(AppNotInstalledError);
      expect(calls).toEqual([]);
    });

    it("lets a key-file mode error through and makes no request", async () => {
      chmodSync(keyPath, 0o644);
      await expect(identity().installationToken("acme/proj")).rejects.toThrow(/chmod 600/);
      expect(calls).toEqual([]);
    });

    it("evicts a stale cached installation id when minting answers 404", async () => {
      cache.writeInstallationId(123, "acme/proj", 77);
      mintStatus = 404;
      await expect(identity().installationToken("acme/proj")).rejects.toBeInstanceOf(TokenMintError);
      expect(cache.readInstallationId(123, "acme/proj")).toBeUndefined();
    });

    it("reads the bot user once and builds the noreply identity from it", async () => {
      const app = identity();
      expect(app.login).toBe("dash[bot]");
      expect(await app.commitIdentity()).toEqual({
        name: "dash[bot]",
        email: "4242+dash[bot]@users.noreply.github.com",
      });
      expect(await app.botUserId()).toBe(4242);
      expect(calls.filter((c) => c.route === "GET /users/{username}")).toHaveLength(1);
    });
  });

  describe("bot user persistence", () => {
    it("lets a second instance sharing the home skip the lookup, with the file at 0600", async () => {
      await identity().botUserId();
      const second = await identity().commitIdentity();
      expect(second.email).toBe("4242+dash[bot]@users.noreply.github.com");
      expect(calls.filter((c) => c.route === "GET /users/{username}")).toHaveLength(1);
      const file = join(root, "frh", "github-app", "123", "bot-user-dash.json");
      expect(statSync(file).mode & 0o777).toBe(0o600);
      expect(statSync(join(root, "frh", "github-app", "123")).mode & 0o777).toBe(0o700);
    });

    it("falls back to the lookup when the file is corrupt", async () => {
      await identity().botUserId();
      writeFileSync(join(root, "frh", "github-app", "123", "bot-user-dash.json"), "{nope");
      expect(await identity().botUserId()).toBe(4242);
      expect(calls.filter((c) => c.route === "GET /users/{username}")).toHaveLength(2);
    });

    it("writes nothing for a slug that is not a safe file name", async () => {
      const app = new KeyFileGitHubAppIdentity({
        appId: 123,
        slug: "../evil",
        keyPath,
        cache,
        guard: new KeyFileGuard({ home: root }),
      });
      expect(await app.botUserId()).toBe(4242);
      expect(existsSync(join(root, "frh"))).toBe(false);
    });
  });

  describe("ConfiguredGitHubAppIdentitySource", () => {
    const source = () => new ConfiguredGitHubAppIdentitySource({ cache });

    it("reports no identity without app keys or env token", () => {
      expect(source().resolve({}, {})).toBeUndefined();
    });

    it("throws naming the missing keys when partly configured", () => {
      expect(() => source().resolve({ githubAppId: 1 }, {})).toThrow(/githubAppSlug, githubAppPrivateKeyPath/);
    });

    it("returns a key identity when all three keys are set", () => {
      const found = source().resolve(
        { githubAppId: 1, githubAppSlug: "dash", githubAppPrivateKeyPath: keyPath },
        {},
      );
      expect(found?.login).toBe("dash[bot]");
    });

    it("prefers the env token, never opens the key and writes no cache", async () => {
      const found = source().resolve(
        { githubAppId: 1, githubAppSlug: "dash", githubAppPrivateKeyPath: join(root, "nope.pem") },
        { githubAppToken: "ghs_env" },
      );
      expect(await found?.installationToken("acme/proj")).toBe("ghs_env");
      expect(calls).toEqual([]);
      expect(existsSync(join(root, "frh"))).toBe(false);
      await found?.botUserId();
      expect(calls.map((c) => c.auth)).toEqual(["ghs_env"]);
    });

    it("prefers the token file over the env token and the key", async () => {
      const githubAppTokenFile = join(root, "token");
      writeFileSync(githubAppTokenFile, "ghs_file\n");

      const found = source().resolve(
        { githubAppId: 1, githubAppSlug: "dash", githubAppPrivateKeyPath: keyPath },
        { githubAppTokenFile, githubAppToken: "ghs_env" },
      );

      expect(await found?.installationToken("acme/proj")).toBe("ghs_file");
      expect(calls).toEqual([]);
    });

    it("treats an empty token file variable as unset", async () => {
      const found = source().resolve({}, { githubAppTokenFile: "", githubAppToken: "ghs_env", githubAppSlug: "dash" });

      expect(await found?.installationToken("acme/proj")).toBe("ghs_env");
    });

    it("requires a slug with a token file", () => {
      expect(() => source().resolve({}, { githubAppTokenFile: join(root, "token") })).toThrow(
        /githubAppSlug.*FLIGHT_RULES_GITHUB_APP_SLUG/,
      );
    });

    it("takes the slug from the environment, and errors naming both sources when absent", () => {
      expect(source().resolve({}, { githubAppToken: "t", githubAppSlug: "dash" })?.login).toBe("dash[bot]");
      expect(() => source().resolve({}, { githubAppToken: "t" })).toThrow(
        /githubAppSlug.*FLIGHT_RULES_GITHUB_APP_SLUG/,
      );
    });

    it("prefers the config slug over the environment slug even with an env token", () => {
      const found = source().resolve({ githubAppSlug: "config-app" }, { githubAppToken: "t", githubAppSlug: "env-app" });
      expect(found?.login).toBe("config-app[bot]");
    });

    it("carries the co-author when both name and email are set", () => {
      const found = source().resolve(
        { githubAppSlug: "dash", coAuthorName: "Seth A", coAuthorEmail: "s@example.com" },
        { githubAppToken: "t" },
      );
      expect(found?.coAuthor()).toEqual({ name: "Seth A", email: "s@example.com" });
    });
  });
});
