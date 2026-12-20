import { execFileSync } from "node:child_process";

export interface RecordedRequest {
  route: string;
  params: Record<string, unknown>;
}

export interface FakeGitHubOptions {
  bareDirectory: string;
  env: NodeJS.ProcessEnv;
  verified?: (commitNumber: number) => boolean;
  failures?: Array<{ match: string; error: unknown }>;
}

/**
 * A Git Data API backed by a bare repository: trees, blobs, commits and refs
 * are really written there, so a test can fetch what a push created.
 */
export class FakeGitHubGitData {
  readonly requests: RecordedRequest[] = [];
  private commitsCreated = 0;

  constructor(private readonly options: FakeGitHubOptions) {}

  request = async (route: string, params: Record<string, unknown>): Promise<{ data: unknown }> => {
    const body = Object.fromEntries(Object.entries(params).filter(([key]) => key !== "owner" && key !== "repo"));
    this.requests.push({ route, params: body });
    const failureIndex = (this.options.failures ?? []).findIndex((failure) => route.includes(failure.match));
    if (failureIndex !== -1) throw this.options.failures?.splice(failureIndex, 1)[0]?.error;

    if (route.startsWith("GET ") && route.includes("/git/ref/heads/")) return { data: this.readRef(route) };
    if (route.endsWith("/git/blobs")) return { data: { sha: this.createBlob(params["content"] as string) } };
    if (route.endsWith("/git/trees")) return { data: { sha: this.createTree(params) } };
    if (route.endsWith("/git/commits")) return { data: this.createCommit(params) };
    if (route.startsWith("PATCH ")) return { data: this.writeRef(`refs/${route.split("/git/refs/")[1] ?? ""}`, params["sha"] as string) };
    return { data: this.writeRef(params["ref"] as string, params["sha"] as string) };
  };

  git(args: string[], input?: string | Buffer, extraEnv: NodeJS.ProcessEnv = {}): string {
    return execFileSync("git", args, {
      cwd: this.options.bareDirectory,
      env: { ...this.options.env, ...extraEnv },
      input,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    }).trim();
  }

  private readRef(route: string): { object: { sha: string } } {
    const ref = route.split("/git/ref/")[1] ?? "";
    try {
      return { object: { sha: this.git(["rev-parse", "--verify", `refs/${ref}`]) } };
    } catch {
      throw Object.assign(new Error("Not Found"), { status: 404 });
    }
  }

  private writeRef(ref: string, sha: string): { object: { sha: string } } {
    this.git(["update-ref", ref, sha]);
    return { object: { sha } };
  }

  private createBlob(base64: string): string {
    return this.git(["hash-object", "-w", "--stdin"], Buffer.from(base64, "base64"));
  }

  private createTree(params: Record<string, unknown>): string {
    const entries = params["tree"] as Array<{ path: string; mode: string; sha?: string | null; content?: string }>;
    const index = `${this.options.bareDirectory}/fake-index`;
    const env = { GIT_INDEX_FILE: index };
    if (params["base_tree"] === undefined) this.git(["read-tree", "--empty"], undefined, env);
    else this.git(["read-tree", params["base_tree"] as string], undefined, env);

    for (const entry of entries) {
      if (entry.sha === null) {
        this.git(["update-index", "--index-info"], `0 ${"0".repeat(40)}\t${entry.path}\n`, env);
        continue;
      }
      const sha = entry.sha ?? this.git(["hash-object", "-w", "--stdin"], entry.content, env);
      this.git(["update-index", "--index-info"], `${entry.mode} ${sha}\t${entry.path}\n`, env);
    }
    return this.git(["write-tree"], undefined, env);
  }

  private createCommit(params: Record<string, unknown>): unknown {
    this.commitsCreated += 1;
    const parents = (params["parents"] as string[]).flatMap((parent) => ["-p", parent]);
    const identity = {
      GIT_AUTHOR_NAME: "app[bot]",
      GIT_AUTHOR_EMAIL: "app@users.noreply.github.com",
      GIT_COMMITTER_NAME: "GitHub",
      GIT_COMMITTER_EMAIL: "noreply@github.com",
    };
    const sha = this.git(["commit-tree", params["tree"] as string, ...parents], params["message"] as string, identity);
    const verified = this.options.verified?.(this.commitsCreated) ?? true;
    return { sha, verification: { verified, reason: verified ? "valid" : "unsigned" } };
  }
}
