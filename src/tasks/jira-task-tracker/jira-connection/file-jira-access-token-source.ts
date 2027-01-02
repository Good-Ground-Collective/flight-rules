import type { Stats } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import {
  FileJiraAccessTokenSourcePropsSchema,
  type FileJiraAccessTokenSourceProps,
} from "./file-jira-access-token-source.schema.js";
import type { JiraAccessTokenSource } from "./jira-access-token-source.js";
import { JiraAccessTokenSchema } from "./jira-access-token.schema.js";
import { JiraTokenFileModeError, UnusableJiraTokenFileError, type JiraTokenFileProblem } from "./jira-connection-errors.js";

const unreadable: JiraTokenFileProblem = "is missing or cannot be read";

/**
 * Reads the OAuth token from a file that something outside flight-rules keeps current.
 * The file is read on every use and nothing is held in memory, so a rewritten token takes effect at once.
 */
export class FileJiraAccessTokenSource implements JiraAccessTokenSource {
  private readonly tokenFile: string;

  constructor(props: FileJiraAccessTokenSourceProps) {
    this.tokenFile = FileJiraAccessTokenSourcePropsSchema.parse(props).tokenFile;
  }

  async accessToken(): Promise<string> {
    const content = (await this.readTokenFile()).trim();
    if (content === "") throw new UnusableJiraTokenFileError("is empty");

    const token = JiraAccessTokenSchema.safeParse(content);
    if (!token.success) throw new UnusableJiraTokenFileError("does not hold a single value of printable characters");
    return token.data;
  }

  async verifyTokenFileMode(): Promise<void> {
    const mode = (await this.tokenFileStats()).mode & 0o777;
    if ((mode & 0o077) !== 0) throw new JiraTokenFileModeError(mode);
  }

  /** Drops the underlying error for the same reason as {@link FileJiraAccessTokenSource.readTokenFile}. */
  private async tokenFileStats(): Promise<Stats> {
    try {
      return await stat(this.tokenFile);
    } catch {
      throw new UnusableJiraTokenFileError(unreadable);
    }
  }

  /** The underlying error is dropped because it quotes the variable's value, which may be a misplaced token. */
  private async readTokenFile(): Promise<string> {
    try {
      return await readFile(this.tokenFile, "utf8");
    } catch {
      throw new UnusableJiraTokenFileError(unreadable);
    }
  }
}
