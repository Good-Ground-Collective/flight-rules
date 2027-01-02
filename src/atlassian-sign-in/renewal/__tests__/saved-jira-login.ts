import type { NewJiraLogin } from "../../jira-login/jira-login.schema.js";

export const verifier = "v".repeat(43);

/** A sign-in whose access token has this many minutes left, or is this long expired when negative. */
export const signInWith = (service: string, minutesLeft: number): NewJiraLogin => ({
  service,
  login: "sealed-1",
  accessToken: {
    value: "access-1",
    expiresAt: new Date(Date.now() + minutesLeft * 60_000).toISOString(),
    scope: "read:jira-work",
  },
  sites: [{ host: "acme.atlassian.net", cloudId: "11111111-2222-3333-4444-555555555555", name: "acme" }],
  signedInAt: "2026-12-01T00:00:00Z",
  renewedAt: "2026-12-01T00:00:00Z",
  verifier,
});
