import { z } from "zod";
import { JiraHostSchema } from "../tasks/jira-task-tracker/jira-host.js";
import { ReporterAccountIdSchema } from "../tasks/task-tracker/reporter-account-id.schema.js";

/** The names a Jira API token is read from, first set one wins. */
const jiraApiTokenVariables = ["JIRA_TOKEN", "JIRA_API_TOKEN", "JIRA_API_KEY"] as const;

/** A variable exported with no value, or only spaces, counts as unset. */
const SetVariableSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().optional(),
);

const EnvSchema = z.object({
  githubToken: z.string().optional(),
  ghToken: z.string().optional(),
  ghLoginSetting: z.string().optional().describe("The value of FLIGHT_RULES_GH_LOGIN; \"off\" keeps the gh login unused."),
  githubAppToken: z.string().optional(),
  githubAppTokenFile: z.string().optional(),
  githubAppSlug: z.string().optional(),
  jiraToken: SetVariableSchema,
  jiraTokenVariable: z.enum(jiraApiTokenVariables).optional().describe("The variable jiraToken was read from."),
  jiraEmail: SetVariableSchema,
  jiraHost: SetVariableSchema.pipe(JiraHostSchema.optional()),
  jiraOauthTokenFile: SetVariableSchema,
  jiraOauthToken: SetVariableSchema,
  jiraCloudId: SetVariableSchema,
  jiraReporterAccountId: SetVariableSchema.pipe(ReporterAccountIdSchema.optional()),
});

const ProcessEnvironmentSchema = z.record(z.string(), z.string().optional());

export type Env = z.infer<typeof EnvSchema>;
export type JiraApiTokenVariable = (typeof jiraApiTokenVariables)[number];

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

    const jiraTokenVariable = jiraApiTokenVariables.find((name) => SetVariableSchema.safeParse(source[name]).data !== undefined);

    this.cachedEnv = EnvSchema.parse({
      githubToken: source["GITHUB_TOKEN"],
      ghToken: source["GH_TOKEN"],
      ghLoginSetting: source["FLIGHT_RULES_GH_LOGIN"],
      githubAppToken: source["FLIGHT_RULES_GITHUB_APP_TOKEN"],
      githubAppTokenFile: source["FLIGHT_RULES_GITHUB_APP_TOKEN_FILE"],
      githubAppSlug: source["FLIGHT_RULES_GITHUB_APP_SLUG"],
      jiraToken: jiraTokenVariable === undefined ? undefined : source[jiraTokenVariable],
      jiraTokenVariable,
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

/** The whole environment this process was started with, for consumers that pass it on to programs they start. */
export interface ProcessEnvironment {
  /** A copy, so nothing a consumer does to it reaches the process. */
  snapshot(): z.infer<typeof ProcessEnvironmentSchema>;
}

export class NodeProcessEnvironment implements ProcessEnvironment {
  snapshot(): z.infer<typeof ProcessEnvironmentSchema> {
    return ProcessEnvironmentSchema.parse({ ...process.env });
  }
}

export const processEnvironment: ProcessEnvironment = new NodeProcessEnvironment();
