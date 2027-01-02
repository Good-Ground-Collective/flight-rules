import type { ReadinessCheck } from "../readiness.schema.js";
/** Confirms that only its owner can access the file holding the Jira OAuth token. */
export interface JiraTokenFileCheck {
    inspect(): Promise<ReadinessCheck>;
}
