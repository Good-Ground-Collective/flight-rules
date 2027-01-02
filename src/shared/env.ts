import { z } from "zod";
import { JiraHostSchema } from "../tasks/jira-task-tracker/jira-host.js";
import { ReporterAccountIdSchema } from "../tasks/task-tracker/reporter-account-id.schema.js";

/** A variable exported with no value, or only spaces, counts as unset; a list yields its first set variable. */
const SetVariableSchema = z.preprocess(
  (value) => [value].flat().find((candidate) => candidate !== undefined && (typeof candidate !== "string" || candidate.trim() !== "")),
  z.string().optional(),
);

const EnvSchema = z.object({
  githubToken: z.string().optional(),
  githubAppToken: z.string().optional(),
  githubAppTokenFile: z.string().optional(),
  githubAppSlug: z.string().optional(),
  jiraToken: SetVariableSchema,
  jiraEmail: SetVariableSchema,
  jiraHost: SetVariableSchema.pipe(JiraHostSchema.optional()),
  jiraOauthTokenFile: SetVariableSchema,
  jiraOauthToken: SetVariableSchema,
  jiraCloudId: SetVariableSchema,
  jiraReporterAccountId: SetVariableSchema.pipe(ReporterAccountIdSchema.optional()),
});

export type Env = z.infer<typeof EnvSchema>;

export class EnvLoader {
  private readonly overrides: Partial<Env>;
  private cachedEnv: Env | null = null;

  constructor(overrides: Partial<Env> = {}) {
    this.overrides = overrides;
  }

  public load(
    source: Record<string, unknown> = process.env,
    forceRefresh: boolean = false,
  ): Env {
    if (!forceRefresh && this.cachedEnv) return this.cachedEnv;

    this.cachedEnv = EnvSchema.parse({
      githubToken: source["GITHUB_TOKEN"],
      githubAppToken: source["FLIGHT_RULES_GITHUB_APP_TOKEN"],
      githubAppTokenFile: source["FLIGHT_RULES_GITHUB_APP_TOKEN_FILE"],
      githubAppSlug: source["FLIGHT_RULES_GITHUB_APP_SLUG"],
      jiraToken: [source["JIRA_TOKEN"], source["JIRA_API_TOKEN"], source["JIRA_API_KEY"]],
      jiraEmail: source["JIRA_EMAIL"],
      jiraHost: source["JIRA_HOST"],
      jiraOauthTokenFile: source["JIRA_OAUTH_TOKEN_FILE"],
      jiraOauthToken: source["JIRA_OAUTH_TOKEN"],
      jiraCloudId: source["JIRA_CLOUD_ID"],
      jiraReporterAccountId: source["JIRA_REPORTER_ACCOUNT_ID"],
    });

    this.cachedEnv = {
      ...this.cachedEnv,
      ...this.overrides,
    };

    return this.cachedEnv;
  }
}
