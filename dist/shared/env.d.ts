import { z } from "zod";
/** The names a Jira API token is read from, first set one wins. */
declare const jiraApiTokenVariables: readonly ["JIRA_TOKEN", "JIRA_API_TOKEN", "JIRA_API_KEY"];
declare const EnvSchema: z.ZodObject<{
    githubToken: z.ZodOptional<z.ZodString>;
    ghToken: z.ZodOptional<z.ZodString>;
    ghLoginSetting: z.ZodOptional<z.ZodString>;
    githubAppToken: z.ZodOptional<z.ZodString>;
    githubAppTokenFile: z.ZodOptional<z.ZodString>;
    githubAppSlug: z.ZodOptional<z.ZodString>;
    jiraToken: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    jiraTokenVariable: z.ZodOptional<z.ZodEnum<{
        JIRA_TOKEN: "JIRA_TOKEN";
        JIRA_API_TOKEN: "JIRA_API_TOKEN";
        JIRA_API_KEY: "JIRA_API_KEY";
    }>>;
    jiraEmail: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    jiraHost: z.ZodPipe<z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>, z.ZodOptional<z.ZodPipe<z.ZodString, z.ZodTransform<string, string>>>>;
    jiraOauthTokenFile: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    jiraOauthToken: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    jiraCloudId: z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>;
    jiraReporterAccountId: z.ZodPipe<z.ZodPreprocess<z.ZodOptional<z.ZodString>, unknown>, z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
declare const ProcessEnvSchema: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
export type Env = z.infer<typeof EnvSchema>;
export type JiraApiTokenVariable = (typeof jiraApiTokenVariables)[number];
export declare class EnvLoader {
    private readonly overrides;
    private cachedEnv;
    constructor(overrides?: Partial<Env>);
    load(source?: Record<string, unknown>, forceRefresh?: boolean): Env;
}
/** The whole environment this process was started with, for consumers that pass it on to programs they start. */
export interface ProcessEnv {
    /** A copy, so nothing a consumer does to it reaches the process. */
    snapshot(): z.infer<typeof ProcessEnvSchema>;
}
export declare class NodeProcessEnv implements ProcessEnv {
    snapshot(): z.infer<typeof ProcessEnvSchema>;
}
export declare const processEnv: ProcessEnv;
export {};
