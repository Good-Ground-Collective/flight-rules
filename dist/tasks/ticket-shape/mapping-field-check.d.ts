import type { Config } from "../../shared/config.js";
import type { ReadinessCheck } from "../readiness/readiness.schema.js";
import type { LoadedJiraMapping } from "./loaded-jira-mapping.js";
export type MappingFieldCheckInput = {
    config: Config;
    mappings: LoadedJiraMapping[];
};
export interface MappingFieldCheck {
    inspect(input: MappingFieldCheckInput): Promise<ReadinessCheck[]>;
}
