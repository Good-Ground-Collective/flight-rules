import {
  EnvJiraAccessTokenSourcePropsSchema,
  type EnvJiraAccessTokenSourceProps,
} from "./env-jira-access-token-source.schema.js";
import type { JiraAccessTokenSource } from "./jira-access-token-source.js";

/** Gives the OAuth token taken from the environment, which stays the same for the life of the process. */
export class EnvJiraAccessTokenSource implements JiraAccessTokenSource {
  private readonly token: string;

  constructor(props: EnvJiraAccessTokenSourceProps) {
    this.token = EnvJiraAccessTokenSourcePropsSchema.parse(props).token;
  }

  accessToken(): Promise<string> {
    return Promise.resolve(this.token);
  }
}
