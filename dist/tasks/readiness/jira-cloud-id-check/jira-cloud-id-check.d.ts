import type { ReadinessCheck } from "../readiness.schema.js";
/** Compares the configured cloud id with the one the Jira site says is its own. */
export interface JiraCloudIdCheck {
    /** Gives no entry when the site doesn't say. */
    inspect(): Promise<ReadinessCheck | undefined>;
}
