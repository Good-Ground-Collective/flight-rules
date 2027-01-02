import { HeaderSafeTokenSchema } from "../../../../shared/header-safe-token/header-safe-token.schema.js";

/** A Jira access token has to be one that can be sent in a header. */
export const JiraAccessTokenSchema = HeaderSafeTokenSchema;
