import { FileJiraLoginStore } from "../../jira-login/file-jira-login-store.js";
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

export const cloudId = "11111111-2222-3333-4444-555555555555";

export const jiraAndConfluenceScope = "read:jira-work read:page:confluence";

/**
 * Saves a sign-in under a flight-rules home, with its verifier in the file so that no keychain is
 * asked, and gives the login file's path.
 */
export async function saveFileLogin(
  home: string,
  signIn: { service?: string; minutesLeft?: number; host?: string; scope?: string } = {},
): Promise<string> {
  const store = new FileJiraLoginStore({ env: { FLIGHT_RULES_HOME: home }, platform: "linux" });
  const login = signInWith(signIn.service ?? "http://127.0.0.1:9", signIn.minutesLeft ?? 60);

  await store.replace({
    ...login,
    accessToken: { ...login.accessToken, scope: signIn.scope ?? jiraAndConfluenceScope },
    sites: [{ host: signIn.host ?? "acme.atlassian.net", cloudId, name: "acme" }],
  });
  return store.path();
}
