import { z } from "zod";
import { JiraApiError } from "../jira-task-tracker/jira-api-error.js";
import { JiraClient } from "../jira-task-tracker/jira-client.js";
import type { JiraConnection } from "../jira-task-tracker/jira-connection/jira-connection.schema.js";
import {
  jiraConnectionSource,
  type JiraConnectionSource,
} from "../jira-task-tracker/jira-connection/jira-connection-source.js";
import type { JiraConnectionResolution } from "../jira-task-tracker/jira-connection/jira-connection-resolution.js";
import { EnvLoader } from "../../shared/env.js";
import { NodeJiraSignInDiagnostics } from "../readiness/jira-sign-in-diagnostics/node-jira-sign-in-diagnostics.js";
import type { ReadinessCheck } from "../readiness/readiness.schema.js";
import type { JiraSignInDiagnostics } from "../readiness/jira-sign-in-diagnostics/jira-sign-in-diagnostics.js";
import type { JiraFieldType } from "./jira-field.js";
import { SiteJiraFieldResolver } from "./jira-field-resolver.js";
import { JiraProjectFieldScope } from "./jira-project-field-scope.js";
import type { JiraProjectFields } from "./jira-project-fields.js";
import type { JiraRequester } from "./jira-requester.js";
import type { LoadedJiraMapping } from "./loaded-jira-mapping.js";
import type { MappingFieldCheck, MappingFieldCheckInput } from "./mapping-field-check.js";

const checkName = "ticket-shape-fields";
const mappingDocs = "see docs/ticket-shape-mappings.md";

const JiraMappingFieldCheckPropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()),
  timeoutMs: z.int().positive().max(60_000).default(10_000),
  connect: z
    .custom<(connection: JiraConnection) => JiraRequester>((value) => typeof value === "function")
    .default(() => (connection: JiraConnection) => new JiraClient(connection)),
  jiraConnections: z
    .custom<JiraConnectionSource>((value) => typeof value === "object" && value !== null)
    .default(() => jiraConnectionSource)
    .describe("Decides how to sign in to Jira; the default does not use the saved Jira login."),
});
export type JiraMappingFieldCheckProps = z.input<typeof JiraMappingFieldCheckPropsSchema>;

type FieldReference = { section: string; label: string | undefined; reference: string };

/**
 * Warns when a Jira ticket shape mapping names a field the configured Jira
 * site no longer has: missing from Jira or from the project's issue type,
 * named by more than one field, or of a type the read path does not render.
 * Mappings for another site are listed as not checked, and a missing
 * credential or an unreachable site skips the check with the reason. Every
 * check it returns is non-required, so it never fails the report.
 */
export class JiraMappingFieldCheck implements MappingFieldCheck {
  private readonly env: Record<string, string | undefined>;
  private readonly timeoutMs: number;
  private readonly connect: (connection: JiraConnection) => JiraRequester;
  private readonly jiraConnections: JiraConnectionSource;

  constructor(props: JiraMappingFieldCheckProps) {
    const parsed = JiraMappingFieldCheckPropsSchema.parse(props);
    this.env = parsed.env;
    this.timeoutMs = parsed.timeoutMs;
    this.connect = parsed.connect;
    this.jiraConnections = parsed.jiraConnections;
  }

  async inspect(input: MappingFieldCheckInput): Promise<ReadinessCheck[]> {
    if (input.config.tracker !== "jira" || input.mappings.length === 0) return [];

    const env = new EnvLoader().load(this.env);
    const host = env.jiraHost ?? input.config.jiraHost;
    if (host === undefined) {
      return [this.skipped("neither JIRA_HOST nor jiraHost is set, so the configured site is unknown")];
    }

    const site = this.hostName(host);
    const sameSite = input.mappings.filter((mapping) => mapping.site === site);
    const otherSites = input.mappings.filter((mapping) => mapping.site !== site);
    const checks = otherSites.map((mapping) => this.notChecked(mapping, site));
    if (sameSite.length === 0) return checks;

    let jira: JiraConnectionResolution;
    try {
      jira = this.jiraConnections.resolve(input.config, env);
    } catch (error) {
      return [...checks, this.skipped(error instanceof Error ? error.message : String(error))];
    }
    if (jira.kind === "missing") {
      const names = jira.missing.map((item) => item.name).join(" and ");
      return [...checks, this.skipped(`no Jira credentials: set ${names}`)];
    }

    const savedLogin = jira.signIn.method === "saved login";
    const signInDiagnostics = new NodeJiraSignInDiagnostics({ connection: jira.connection, savedLogin });
    const tokensBefore = await signInDiagnostics.currentTokens();

    const unusable = signInDiagnostics.savedLoginFailure();
    const found =
      unusable === undefined
        ? await this.queryMappings(sameSite, site, jira.connection, signInDiagnostics)
        : [this.skipped(`${site} could not be queried: ${unusable.message}`)];

    const diagnostics = await signInDiagnostics.redactorSince(this.env, tokensBefore);
    return diagnostics.redactChecks([...checks, ...found]);
  }

  private async queryMappings(
    mappings: LoadedJiraMapping[],
    site: string,
    connection: JiraConnection,
    signInDiagnostics: JiraSignInDiagnostics,
  ): Promise<ReadinessCheck[]> {
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), this.timeoutMs);
    try {
      const requester = this.connect(connection);
      const expired = new Promise<never>((_, reject) =>
        deadline.signal.addEventListener("abort", () => reject(new Error("deadline passed")), { once: true }),
      );
      return await Promise.race([this.checkMappings(mappings, requester, deadline.signal), expired]);
    } catch (error) {
      if (deadline.signal.aborted) {
        return [this.skipped(`${site} did not answer within ${this.timeoutMs} ms`)];
      }
      const reason = error instanceof Error ? error.message : String(error);
      const remedy = error instanceof JiraApiError && error.status === 401 ? signInDiagnostics.refusalRemedy() : undefined;
      return [this.skipped(`${site} could not be queried: ${reason}`, remedy)];
    } finally {
      clearTimeout(timer);
    }
  }

  private async checkMappings(
    mappings: LoadedJiraMapping[],
    requester: JiraRequester,
    signal: AbortSignal,
  ): Promise<ReadinessCheck[]> {
    const resolver = new SiteJiraFieldResolver({ requester, signal, requireFieldTypes: true });
    const scope = new JiraProjectFieldScope({ requester, signal });
    const problems: ReadinessCheck[] = [];
    let checked = 0;

    for (const mapping of mappings) {
      let project: JiraProjectFields;
      try {
        project = await scope.fieldsFor(mapping.project, mapping.issueTypes);
      } catch (error) {
        if (!(error instanceof JiraApiError) || (error.status !== 403 && error.status !== 404)) throw error;
        problems.push(
          this.problem(mapping, `Jira answered ${error.status} reading project ${mapping.project}: ${error.message}`),
        );
        continue;
      }
      for (const type of project.unknownIssueTypes) {
        problems.push(
          this.problem(mapping, `issue type "${type}" does not exist in project ${mapping.project}`),
        );
      }

      for (const entry of this.referencesIn(mapping)) {
        checked += 1;
        const problem = await this.problemWith(entry, mapping, resolver, project);
        if (problem !== undefined) problems.push(problem);
      }
    }

    if (problems.length > 0) return problems;
    return [
      {
        name: checkName,
        ok: true,
        required: false,
        detail: `${checked} mapped field${checked === 1 ? "" : "s"} found in Jira`,
      },
    ];
  }

  private async problemWith(
    entry: FieldReference,
    mapping: LoadedJiraMapping,
    resolver: SiteJiraFieldResolver,
    project: JiraProjectFields,
  ): Promise<ReadinessCheck | undefined> {
    const resolution = await resolver.resolve(entry.reference);
    const label = entry.label === undefined ? "" : ` (${entry.label})`;
    const named = `section ${entry.section}${label}: field "${entry.reference}"`;

    if (resolution.kind === "missing") {
      return this.problem(mapping, `${named} is missing: no Jira field has that id or name`);
    }

    const candidates =
      resolution.kind === "found" ? [resolution.field] : resolution.fields;
    const onProject = candidates.filter((field) => project.fields.has(field.id));

    if (onProject.length === 0) {
      return this.problem(mapping, `${named} is missing: Jira has it but project ${mapping.project} does not offer it`);
    }
    if (mapping.issueTypes !== undefined) {
      const lacking = project.issueTypes
        .filter((type) => !onProject.some((field) => type.fields.has(field.id)))
        .map((type) => type.name);
      if (lacking.length > 0) {
        return this.problem(
          mapping,
          `${named} is missing: issue type${lacking.length === 1 ? "" : "s"} ${lacking.join(", ")} in project ${mapping.project} ${lacking.length === 1 ? "does" : "do"} not offer it`,
        );
      }
    }
    if (onProject.length > 1) {
      const ids = onProject.map((field) => field.id).join(", ");
      return this.problem(mapping, `${named} is ambiguous: the name matches ${ids}; use a field id`);
    }

    const [field] = onProject;
    const scoped = field === undefined ? undefined : project.fields.get(field.id);
    const type = scoped?.schema ?? field?.schema;
    if (!this.isRendered(type)) {
      return this.problem(mapping, `${named} is unsupported: type ${this.describe(type)} is not rendered`);
    }
    return undefined;
  }

  private referencesIn(mapping: LoadedJiraMapping): FieldReference[] {
    return Object.entries(mapping.sections).flatMap(([section, value]): FieldReference[] =>
      typeof value === "string"
        ? [{ section, label: undefined, reference: value }]
        : Object.entries(value).map(([label, reference]) => ({ section, label, reference })),
    );
  }

  /** Rich text, plain text, select, multi-select, date, URL, user and number fields. */
  private isRendered(type: JiraFieldType | undefined): boolean {
    if (type?.type === undefined) return false;
    if (type.type === "array") return type.items === "option";
    return ["string", "option", "date", "user", "number"].includes(type.type);
  }

  private describe(type: JiraFieldType | undefined): string {
    if (type?.type === undefined) return "unknown";
    return type.items === undefined ? type.type : `${type.type} of ${type.items}`;
  }

  private problem(mapping: LoadedJiraMapping, message: string): ReadinessCheck {
    return {
      name: checkName,
      ok: false,
      required: false,
      detail: `${mapping.file}: project ${mapping.project}, ${message}`,
      remedy: `Update the mapping or the Jira field; ${mappingDocs}.`,
    };
  }

  private notChecked(mapping: LoadedJiraMapping, configuredSite: string): ReadinessCheck {
    return {
      name: checkName,
      ok: true,
      required: false,
      detail: `${mapping.file}: project ${mapping.project} on ${mapping.site} not checked; the configured Jira site is ${configuredSite}`,
    };
  }

  private skipped(
    reason: string,
    remedy = "Set the Jira credentials and make the site reachable to verify mapped fields.",
  ): ReadinessCheck {
    return {
      name: checkName,
      ok: false,
      required: false,
      detail: `Mapping field check skipped: ${reason}`,
      remedy,
    };
  }

  private hostName(host: string): string {
    try {
      return new URL(`https://${host}`).hostname.toLowerCase();
    } catch {
      return host.toLowerCase();
    }
  }
}
