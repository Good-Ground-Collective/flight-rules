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
});
