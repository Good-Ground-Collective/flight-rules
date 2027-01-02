import type { JiraLogin } from "../../jira-login/jira-login.schema.js";

/** Where a login's secret is kept, as told to the person. */
export const secretPlaces: Record<JiraLogin["verifier"]["keptIn"], string> = {
  keychain: "in the keychain",
  file: "in the login file, which only you can read",
};
