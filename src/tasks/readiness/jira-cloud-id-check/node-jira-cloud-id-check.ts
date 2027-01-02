import { jiraTenantInfoPath } from "../../jira-task-tracker/jira-cloud-id.schema.js";
import type { ReadinessCheck } from "../readiness.schema.js";
import {
  JiraCloudIdCheckPropsSchema,
  JiraTenantInfoSchema,
  type JiraCloudIdCheckProps,
} from "./jira-cloud-id-check.schema.js";
import type { JiraCloudIdCheck } from "./jira-cloud-id-check.js";

/** Advisory, and asked without a credential, since a site tells anyone its cloud id. */
export class NodeJiraCloudIdCheck implements JiraCloudIdCheck {
  private readonly host: string;
  private readonly cloudId: string;
  private readonly timeoutMs: number;

  constructor(props: JiraCloudIdCheckProps) {
    const parsed = JiraCloudIdCheckPropsSchema.parse(props);
    this.host = parsed.host;
    this.cloudId = parsed.cloudId;
    this.timeoutMs = parsed.timeoutMs;
  }

  async inspect(): Promise<ReadinessCheck | undefined> {
    const address = `https://${this.host}${jiraTenantInfoPath}`;
    const siteCloudId = await this.siteCloudId(address);
    if (siteCloudId === undefined) return undefined;

    const name = "jira:cloud-id";
    if (siteCloudId.toLowerCase() === this.cloudId.toLowerCase()) {
      return { name, ok: true, required: false, detail: `the cloud id belongs to ${this.host}` };
    }
    return {
      name,
      ok: false,
      required: false,
      code: "CONFIGURATION",
      detail: `the cloud id belongs to another site than ${this.host}`,
      remedy: `Set JIRA_CLOUD_ID (or jiraCloudId in the config) to the id ${address} shows, or correct jiraHost.`,
    };
  }

  private async siteCloudId(address: string): Promise<string | undefined> {
    try {
      const response = await fetch(address, { signal: AbortSignal.timeout(this.timeoutMs) });
      if (!response.ok) {
        await response.body?.cancel();
        return undefined;
      }
      return JiraTenantInfoSchema.safeParse(await response.json()).data?.cloudId;
    } catch {
      return undefined;
    }
  }
}
