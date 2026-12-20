import type { GitIdentity } from "./git-identity.schema.js";
export interface GitHubAppIdentity {
    /** `<slug>[bot]` */
    readonly login: string;
    /** `repo` is `owner/name`. */
    installationToken(repo: string): Promise<string>;
    /** Drops the cached token for `repo` after a caller saw a 401. */
    evict(repo: string): void;
    botUserId(): Promise<number>;
    commitIdentity(): Promise<GitIdentity>;
    coAuthor(): GitIdentity | undefined;
}
