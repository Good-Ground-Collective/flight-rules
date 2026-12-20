import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppNotInstalledError } from "../../github-app-errors.js";
import { EnvTokenGitHubAppIdentity } from "../env-token-github-app-identity.js";

const world = {
  status: undefined as number | undefined,
  calls: [] as { auth: unknown; params: unknown }[],
};

vi.mock("@octokit/rest", () => ({
  Octokit: vi.fn().mockImplementation(function (options: { auth?: string }) {
    return {
      request: vi.fn(async (_route: string, params: unknown) => {
        world.calls.push({ auth: options.auth, params });
        if (world.status !== undefined) throw Object.assign(new Error("failed"), { status: world.status });
        return { data: { id: 1 } };
      }),
    };
  }),
}));

describe("EnvTokenGitHubAppIdentity.verifyRepositoryAccess", () => {
  const identity = () => new EnvTokenGitHubAppIdentity({ token: "ghs_supplied", slug: "dash" });

  beforeEach(() => {
    world.status = undefined;
    world.calls = [];
  });

  it("reads the repository with the supplied token and the given signal", async () => {
    const signal = new AbortController().signal;
    await identity().verifyRepositoryAccess("acme/repo", signal);
    expect(world.calls).toEqual([
      { auth: "ghs_supplied", params: { owner: "acme", repo: "repo", request: { signal } } },
    ]);
  });

  it("throws AppNotInstalledError on a 404", async () => {
    world.status = 404;
    await expect(identity().verifyRepositoryAccess("acme/repo")).rejects.toBeInstanceOf(AppNotInstalledError);
  });

  it("lets other failures propagate unchanged", async () => {
    world.status = 503;
    await expect(identity().verifyRepositoryAccess("acme/repo")).rejects.toMatchObject({ status: 503 });
  });
});
