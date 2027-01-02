import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GhCliGitHubLogin } from "../gh-cli-github-login.js";
import { GitHubLoginUnavailableError } from "../github-login-unavailable-error.js";
import { installFakeGh, type FakeGh } from "./fake-gh.js";

describe("GhCliGitHubLogin", () => {
  let cwd: string;

  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), "fr-gh-login-"));
  });
  afterEach(() => {
    rmSync(cwd, { recursive: true, force: true });
  });

  const loginWith = (gh: FakeGh, env: Record<string, string> = {}): GhCliGitHubLogin =>
    new GhCliGitHubLogin({ cwd, env: { PATH: gh.path, ...env } });

  const failureOf = (login: GhCliGitHubLogin): Promise<Error> =>
    login.token().then(
      () => {
        throw new Error("expected no login");
      },
      (error: Error) => error,
    );

  it("asks gh for the github.com token with prompts off and no token variables", async () => {
    const gh = installFakeGh(cwd);

    await expect(loginWith(gh, { GITHUB_TOKEN: "made-up" }).token()).resolves.toBe("gho_fake_1");

    expect(gh.calls()).toEqual(["auth token --hostname github.com|unset|unset|1"]);
  });

  it("shares one gh run between parallel requests and holds the token afterwards", async () => {
    const gh = installFakeGh(cwd);
    const login = loginWith(gh);

    await expect(Promise.all([login.token(), login.token(), login.token()])).resolves.toEqual([
      "gho_fake_1",
      "gho_fake_1",
      "gho_fake_1",
    ]);
    await expect(login.token()).resolves.toBe("gho_fake_1");

    expect(gh.calls()).toHaveLength(1);
  });

  it("asks gh again once the token is dropped, and keeps both as secrets", async () => {
    const gh = installFakeGh(cwd);
    const login = loginWith(gh);

    await login.token();
    login.dropToken();

    await expect(login.token()).resolves.toBe("gho_fake_2");
    expect(login.seenSecrets()).toEqual(["gho_fake_1", "gho_fake_2"]);
  });

  it.each([
    [
      "GH_TOKEN is a placeholder",
      { GH_TOKEN: "no-github-access" },
      "because GH_TOKEN is set. Set GITHUB_TOKEN, or unset GH_TOKEN.",
    ],
    ["GH_TOKEN is empty", { GH_TOKEN: "" }, "because GH_TOKEN is set. Set GITHUB_TOKEN, or unset GH_TOKEN."],
    [
      "GITHUB_TOKEN is blank",
      { GITHUB_TOKEN: "  " },
      "because GITHUB_TOKEN is set but blank. Set GITHUB_TOKEN to a token, or unset it.",
    ],
    [
      "the login is turned off",
      { FLIGHT_RULES_GH_LOGIN: "off" },
      "because FLIGHT_RULES_GH_LOGIN is off. Set GITHUB_TOKEN, or unset FLIGHT_RULES_GH_LOGIN.",
    ],
  ])("never asks gh when %s", async (_, env, ending) => {
    const gh = installFakeGh(cwd);

    const error = await failureOf(loginWith(gh, env));

    expect(error).toBeInstanceOf(GitHubLoginUnavailableError);
    expect(error.message).toContain(ending);
    expect(error.message).not.toContain("gh auth login");
    expect(gh.calls()).toEqual([]);
  });

  it("reports a failed gh by status and stderr, without the token it printed, and asks again next time", async () => {
    const leaked = "plain-made-up-secret";
    const gh = installFakeGh(cwd, `printf '${leaked}\\n'; printf 'not signed in ${leaked}\\n' >&2; exit 4`);
    const login = loginWith(gh);

    const error = await failureOf(login);

    expect(error.message).toContain('"gh auth token" failed with status 4: not signed in [REDACTED]');
    expect(error.message).toContain("gh auth login");
    expect(error.message).toContain("GITHUB_TOKEN");
    expect(error.cause).toBeUndefined();
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain(leaked);
    await failureOf(login);
    expect(gh.calls()).toHaveLength(2);
  });

  it("redacts a token from stderr when the failed gh printed it among other lines", async () => {
    const leaked = "plain-made-up-secret";
    const gh = installFakeGh(cwd, `printf 'warning\\n${leaked}\\n'; printf '${leaked}\\n' >&2; exit 4`);

    const error = await failureOf(loginWith(gh));

    expect(error.message).toContain('"gh auth token" failed with status 4: [REDACTED]');
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain(leaked);
  });

  it.each([
    ["an inner newline", "plain-made-up-secret\nsecond-line\n"],
    ["an inner space", "plain-made-up-secret second-word\n"],
  ])("refuses output with %s, without repeating it", async (_, stdout) => {
    const execFileFn = async (): Promise<{ stdout: string; stderr: string }> => ({ stdout, stderr: "" });

    const error = await failureOf(new GhCliGitHubLogin({ env: {}, execFileFn }));

    expect(error).toBeInstanceOf(GitHubLoginUnavailableError);
    expect(error.message).toContain('"gh auth token" did not print a single token');
    const serialized = JSON.stringify(error, Object.getOwnPropertyNames(error));
    for (const run of stdout.trim().split(/\s+/)) expect(serialized).not.toContain(run);
  });

  it("names the system error when gh is not installed", async () => {
    const error = await failureOf(new GhCliGitHubLogin({ cwd, env: { PATH: join(cwd, "empty") } }));

    expect(error.message).toContain('"gh auth token" failed with status ENOENT');
  });

  it("treats empty output as no login", async () => {
    const execFileFn = async (): Promise<{ stdout: string; stderr: string }> => ({ stdout: "\n", stderr: "" });

    const error = await failureOf(new GhCliGitHubLogin({ env: {}, execFileFn }));

    expect(error.message).toContain('"gh auth token" did not print a single token');
  });
});
