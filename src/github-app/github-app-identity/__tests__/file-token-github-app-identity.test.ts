import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnusableTokenFileError } from "../../github-app-errors.js";
import { FileTokenGitHubAppIdentity } from "../file-token-github-app-identity.js";

const world = {
  status: undefined as number | undefined,
  auths: [] as unknown[],
};

vi.mock("@octokit/rest", () => ({
  Octokit: vi.fn().mockImplementation(function (options: { auth?: string }) {
    return {
      request: vi.fn(async () => {
        world.auths.push(options.auth);
        if (world.status !== undefined) throw Object.assign(new Error("failed"), { status: world.status });
        return { data: { id: 4242, login: "dash[bot]" } };
      }),
    };
  }),
}));

describe("FileTokenGitHubAppIdentity", () => {
  let root: string;
  let tokenFile: string;

  beforeEach(() => {
    world.status = undefined;
    world.auths = [];
    root = mkdtempSync(join(tmpdir(), "fr-token-file-"));
    tokenFile = join(root, "token");
    writeFileSync(tokenFile, "  ghs_first\n", { mode: 0o600 });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const identity = () => new FileTokenGitHubAppIdentity({ tokenFile, slug: "dash" });

  it("returns the trimmed token and picks up a rewritten file", async () => {
    const app = identity();
    expect(await app.installationToken()).toBe("ghs_first");

    writeFileSync(tokenFile, "ghs_second\n");
    expect(await app.installationToken()).toBe("ghs_second");

    writeFileSync(tokenFile, "ghs_third\n");
    app.evict();
    expect(await app.installationToken()).toBe("ghs_third");
  });

  it.each(["", " \n"])("rejects an empty file (%j) naming the variable", async (content) => {
    const app = identity();
    await app.installationToken();
    writeFileSync(tokenFile, content);

    await expect(app.installationToken()).rejects.toThrow(/FLIGHT_RULES_GITHUB_APP_TOKEN_FILE is empty/);
  });

  it("rejects a missing file naming the variable and not its value", async () => {
    tokenFile = join(root, "ghs_misplaced");

    const failure = await identity()
      .installationToken()
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(UnusableTokenFileError);
    expect(String(failure)).toContain("FLIGHT_RULES_GITHUB_APP_TOKEN_FILE");
    expect(String(failure)).not.toContain("ghs_misplaced");
    expect((failure as Error).cause).toBeUndefined();
  });

  it("looks up the bot user with the current token after a failed lookup, then keeps the id", async () => {
    const app = identity();
    world.status = 401;
    await expect(app.botUserId()).rejects.toMatchObject({ status: 401 });

    world.status = undefined;
    writeFileSync(tokenFile, "ghs_second");
    expect(await app.commitIdentity()).toEqual({
      name: "dash[bot]",
      email: "4242+dash[bot]@users.noreply.github.com",
    });
    expect(await app.botUserId()).toBe(4242);
    expect(world.auths).toEqual(["ghs_first", "ghs_second"]);
  });

  it("verifies repository access with the token the file holds now", async () => {
    const app = identity();
    await app.verifyRepositoryAccess("acme/repo");
    writeFileSync(tokenFile, "ghs_second");
    await app.verifyRepositoryAccess("acme/repo");

    expect(world.auths).toEqual(["ghs_first", "ghs_second"]);
  });
});
