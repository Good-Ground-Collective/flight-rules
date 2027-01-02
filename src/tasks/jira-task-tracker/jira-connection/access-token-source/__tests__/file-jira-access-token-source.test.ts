import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FileJiraAccessTokenSource } from "../file-jira-access-token-source.js";
import { UnusableJiraTokenFileError } from "../../jira-connection-errors.js";

describe("FileJiraAccessTokenSource", () => {
  let root: string;
  let tokenFile: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "fr-jira-token-file-"));
    tokenFile = join(root, "secret-path");
    writeFileSync(tokenFile, "  first-token\n", { mode: 0o600 });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const failureOf = (source: FileJiraAccessTokenSource): Promise<unknown> =>
    source.accessToken().catch((error: unknown) => error);

  const expectSafeFailure = (failure: unknown, problem: string) => {
    expect(failure).toBeInstanceOf(UnusableJiraTokenFileError);
    expect(String(failure)).toContain(`JIRA_OAUTH_TOKEN_FILE ${problem}`);
    expect(String(failure)).not.toContain("secret");
    expect((failure as Error).cause).toBeUndefined();
  };

  it("returns the trimmed token and picks up a rewritten file", async () => {
    const source = new FileJiraAccessTokenSource({ tokenFile });
    expect(await source.accessToken()).toBe("first-token");

    writeFileSync(tokenFile, "second-token\n");

    expect(await source.accessToken()).toBe("second-token");
  });

  it("reads the token from a file that others can read", async () => {
    chmodSync(tokenFile, 0o644);

    expect(await new FileJiraAccessTokenSource({ tokenFile }).accessToken()).toBe("first-token");
  });

  it.each([
    ["nothing", "", "is empty"],
    ["only whitespace", " \n", "is empty"],
    ["two lines", "secret-one\nsecret-two\n", "does not hold a single value"],
    ["two words", "secret one", "does not hold a single value"],
    ["a non-ASCII character", "secret-tok\u00e9n", "does not hold a single value"],
  ])("rejects a file that holds %s", async (_, content, problem) => {
    writeFileSync(tokenFile, content);

    expectSafeFailure(await failureOf(new FileJiraAccessTokenSource({ tokenFile })), problem);
  });

  it.each([
    ["a missing file", () => join(root, "secret-missing")],
    ["a directory in place of the file", () => root],
  ])("rejects %s", async (_, path) => {
    const failure = await failureOf(new FileJiraAccessTokenSource({ tokenFile: path() }));

    expectSafeFailure(failure, "is missing or cannot be read");
    expect(String(failure)).not.toContain(root);
  });
});
