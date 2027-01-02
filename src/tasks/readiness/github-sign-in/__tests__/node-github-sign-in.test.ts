import { describe, expect, it, vi } from "vitest";
import type { GitHubLogin } from "../../../../github-login/github-login.js";
import { GitHubLoginUnavailableError } from "../../../../github-login/github-login-unavailable-error.js";
import type { GitHubTrackerSignIn } from "../github-sign-in.js";
import { NodeGitHubSignIn } from "../node-github-sign-in.js";

const signedIn = (): GitHubLogin => ({
  token: vi.fn<GitHubLogin["token"]>().mockResolvedValue("gho_fake"),
  dropToken: vi.fn(),
  seenSecrets: () => [],
});

const report = (
  env: Record<string, string | undefined>,
  trackerSignIn: GitHubTrackerSignIn | undefined,
  evidence: { ghAuthenticated?: boolean; tokenScopes?: string[]; appLogin?: string } = {},
) =>
  new NodeGitHubSignIn({ env, ...(evidence.appLogin === undefined ? {} : { appLogin: evidence.appLogin }) }).report({
    trackerSignIn,
    ghAuthenticated: evidence.ghAuthenticated ?? false,
    ping: evidence.tokenScopes === undefined ? {} : { tokenScopes: evidence.tokenScopes },
  });

describe("NodeGitHubSignIn.tracker", () => {
  it.each([
    ["the app ahead of GITHUB_TOKEN", { GITHUB_TOKEN: "t" }, "acme[bot]", { source: "app", appLogin: "acme[bot]" }],
    ["GITHUB_TOKEN ahead of the gh login", { GITHUB_TOKEN: "t" }, undefined, { source: "GITHUB_TOKEN" }],
    ["the gh login when GITHUB_TOKEN is unset", {}, undefined, { source: "gh-login" }],
  ])("takes %s", async (_, env, appLogin, expected) => {
    const signIn = new NodeGitHubSignIn({ env, githubLogin: signedIn(), ...(appLogin === undefined ? {} : { appLogin }) });

    expect(await signIn.tracker()).toEqual(expected);
  });

  it("has no sign-in without a token or a login it may use", async () => {
    expect(await new NodeGitHubSignIn({ env: {} }).tracker()).toEqual({ source: "none" });
  });

  it("gives the login's reason when it has no token", async () => {
    const githubLogin = signedIn();
    vi.mocked(githubLogin.token).mockRejectedValue(new GitHubLoginUnavailableError({ reason: "signed out" }));

    expect(await new NodeGitHubSignIn({ env: {}, githubLogin }).tracker()).toEqual({
      source: "none",
      reason: expect.stringContaining("signed out"),
    });
  });

  it("passes on a failure that is not a missing login", async () => {
    const githubLogin = signedIn();
    vi.mocked(githubLogin.token).mockRejectedValue(new Error("unexpected"));

    await expect(new NodeGitHubSignIn({ env: {}, githubLogin }).tracker()).rejects.toThrow("unexpected");
  });
});

describe("NodeGitHubSignIn.report", () => {
  it.each([
    ["GH_TOKEN before GITHUB_TOKEN", { GH_TOKEN: "a", GITHUB_TOKEN: "b" }, false, "GH_TOKEN"],
    ["GITHUB_TOKEN before the stored login", { GITHUB_TOKEN: "b" }, true, "GITHUB_TOKEN"],
    ["the stored login past an empty GH_TOKEN", { GH_TOKEN: "" }, true, "gh login"],
    ["none when gh is signed out", {}, false, "none"],
  ])("gives pull requests %s", (_, env, ghAuthenticated, expected) => {
    expect(report(env, undefined, { ghAuthenticated }).detail).toBe(`pull requests: ${expected}`);
  });

  it("names the app on both sides", () => {
    const appLogin = "acme[bot]";

    expect(report({ GH_TOKEN: "a" }, { source: "app", appLogin }, { appLogin }).detail).toBe(
      "tracker: GitHub App acme[bot]; pull requests: GitHub App acme[bot]; the tracker token's scopes can't be listed",
    );
  });

  it.each([
    ["the gh login", { source: "gh-login" } as const, "gh auth refresh --hostname github.com --scopes project"],
    ["GITHUB_TOKEN", { source: "GITHUB_TOKEN" } as const, "Add the scope to that token"],
  ])("says %s lacks the project scope without being required", (_, trackerSignIn, advice) => {
    const check = report({}, trackerSignIn, { tokenScopes: ["repo", "read:project"] });

    expect(check).toMatchObject({ ok: false, required: false, code: "PERMISSION_DENIED" });
    expect(check.detail).toContain(advice);
  });

  it("says nothing about scopes when the project scope is held", () => {
    expect(report({}, { source: "gh-login" }, { tokenScopes: ["project"] })).toEqual({
      name: "github:sign-in",
      ok: true,
      required: false,
      detail: "tracker: gh login; pull requests: gh login",
    });
  });
});
