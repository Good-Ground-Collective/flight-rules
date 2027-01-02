import { z } from "zod";
import type { JiraConnection } from "../jira-task-tracker/jira-connection/jira-connection.schema.js";
import { type JiraConnectionSource } from "../jira-task-tracker/jira-connection/jira-connection-source.js";
import type { ReadinessCheck } from "../readiness/readiness.schema.js";
import type { JiraRequester } from "./jira-requester.js";
import type { MappingFieldCheck, MappingFieldCheckInput } from "./mapping-field-check.js";
declare const JiraMappingFieldCheckPropsSchema: z.ZodObject<{
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    timeoutMs: z.ZodDefault<z.ZodInt>;
    connect: z.ZodDefault<z.ZodCustom<(connection: JiraConnection) => JiraRequester, (connection: JiraConnection) => JiraRequester>>;
    jiraConnections: z.ZodDefault<z.ZodCustom<JiraConnectionSource, JiraConnectionSource>>;
}, z.core.$strip>;
export type JiraMappingFieldCheckProps = z.input<typeof JiraMappingFieldCheckPropsSchema>;
/**
 * Warns when a Jira ticket shape mapping names a field the configured Jira
 * site no longer has: missing from Jira or from the project's issue type,
 * named by more than one field, or of a type the read path does not render.
 * Mappings for another site are listed as not checked, and a missing
 * credential or an unreachable site skips the check with the reason. Every
 * check it returns is non-required, so it never fails the report.
 */
export declare class JiraMappingFieldCheck implements MappingFieldCheck {
    private readonly env;
    private readonly timeoutMs;
    private readonly connect;
    private readonly jiraConnections;
    constructor(props: JiraMappingFieldCheckProps);
    inspect(input: MappingFieldCheckInput): Promise<ReadinessCheck[]>;
    private queryMappings;
    private checkMappings;
    private problemWith;
    private referencesIn;
    /** Rich text, plain text, select, multi-select, date, URL, user and number fields. */
    private isRendered;
    private describe;
    private problem;
    private notChecked;
    private skipped;
    private hostName;
}
export {};
