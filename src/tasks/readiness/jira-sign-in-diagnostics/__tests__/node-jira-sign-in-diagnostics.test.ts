import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NodeJiraSignInDiagnostics } from "../node-jira-sign-in-diagnostics.js";

const oauth = { host: "acme.atlassian.net", cloudId: "11111111-2222-4333-8444-555555555555" };

describe("NodeJiraSignInDiagnostics", () => {
  it("has no token to add and no advice of its own for an API token", async () => {
    const diagnostics = new NodeJiraSignInDiagnostics({
      connection: { host: "acme.atlassian.net", email: "me@example.test", token: "made-up" },
    });

    await expect(diagnostics.currentTokens()).resolves.toEqual([]);
    expect(diagnostics.refusalRemedy()).toBeUndefined();
  });

  it("gives no token when it cannot be read", async () => {
    const diagnostics = new NodeJiraSignInDiagnostics({
      connection: { ...oauth, accessToken: () => Promise.reject(new Error("unreadable")) },
    });

    await expect(diagnostics.currentTokens()).resolves.toEqual([]);
  });

  it("hides the token from before a request and the one written to the file since", async () => {
    const directory = await mkdtemp(join(tmpdir(), "jira-sign-in-"));
    const tokenFile = join(directory, "token");
    try {
      await writeFile(tokenFile, "first-made-up");
      const diagnostics = new NodeJiraSignInDiagnostics({
        connection: { ...oauth, accessToken: () => readFile(tokenFile, "utf8") },
      });
      const tokensBefore = await diagnostics.currentTokens();

      await writeFile(tokenFile, "renewed-made-up");
      const redactor = await diagnostics.redactorSince({}, tokensBefore);

      expect(redactor.redact("first-made-up then renewed-made-up")).toBe("[REDACTED] then [REDACTED]");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
