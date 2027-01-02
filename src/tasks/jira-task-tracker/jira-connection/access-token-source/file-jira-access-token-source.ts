import { TokenFile } from "../../../../shared/token-file/token-file.js";
import {
  FileJiraAccessTokenSourcePropsSchema,
  type FileJiraAccessTokenSourceProps,
} from "./file-jira-access-token-source.schema.js";
import type { JiraAccessTokenSource } from "./jira-access-token-source.js";
import { JiraAccessTokenSchema } from "./jira-access-token.schema.js";
import { JiraTokenFileModeError, UnusableJiraTokenFileError, type JiraTokenFileProblem } from "../jira-connection-errors.js";

const unreadable: JiraTokenFileProblem = "is missing or cannot be read";

/** Gives the OAuth token from a {@link TokenFile}, as the file holds it at the time of each use. */
export class FileJiraAccessTokenSource implements JiraAccessTokenSource {
  private readonly tokenFile: TokenFile;

  constructor(props: FileJiraAccessTokenSourceProps) {
    this.tokenFile = new TokenFile({ path: FileJiraAccessTokenSourcePropsSchema.parse(props).tokenFile });
  }

  async accessToken(): Promise<string> {
    const content = await this.tokenFile.content();
    if (content === undefined) throw new UnusableJiraTokenFileError(unreadable);
    if (content === "") throw new UnusableJiraTokenFileError("is empty");

    const token = JiraAccessTokenSchema.safeParse(content);
    if (!token.success) throw new UnusableJiraTokenFileError("does not hold a single value of printable characters");
    return token.data;
  }

  async verifyTokenFileMode(): Promise<void> {
    const permissions = await this.tokenFile.permissions();
    if (permissions.access === "unreadable") throw new UnusableJiraTokenFileError(unreadable);
    if (permissions.access === "shared") throw new JiraTokenFileModeError(permissions.mode);
  }
}
