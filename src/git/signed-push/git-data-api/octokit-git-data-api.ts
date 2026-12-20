import { Octokit } from "@octokit/rest";
import type { z } from "zod";
import { GitDataCommitResponseSchema } from "./responses/git-data-commit-response.schema.js";
import { GitDataRefResponseSchema } from "./responses/git-data-ref-response.schema.js";
import { GitDataRequestFailureSchema } from "./responses/git-data-request-failure.schema.js";
import { GitDataShaResponseSchema } from "./responses/git-data-sha-response.schema.js";
import type { CreatedCommit, GitDataApi } from "./git-data-api.js";
import { GitDataTreeRequestSchema } from "./git-data-tree-request.schema.js";
import { OctokitGitDataApiPropsSchema, type OctokitGitDataApiProps } from "./octokit-git-data-api.schema.js";
import { SignedPushApiError, SignedPushNotFastForwardError } from "../signed-push-errors.js";
import type { TreeEntry } from "./tree-entry.schema.js";

/**
 * Git Data API calls for one repository, sent one at a time. GitHub throttles
 * content-creating requests, so a 403 or 429 that names a `retry-after` is
 * waited out and the same request sent again.
 */
export class OctokitGitDataApi implements GitDataApi {
  private readonly props: z.output<typeof OctokitGitDataApiPropsSchema>;
  private readonly octokit: Octokit;
  private readonly maxAttempts = 5;

  constructor(props: OctokitGitDataApiProps) {
    this.props = OctokitGitDataApiPropsSchema.parse(props);
    this.octokit = new Octokit({ auth: this.props.token });
  }

  async branchHead(branch: string): Promise<string | undefined> {
    try {
      const ref = await this.send(`GET /repos/{owner}/{repo}/git/ref/heads/${this.refPath(branch)}`, {}, GitDataRefResponseSchema);
      return ref.object.sha;
    } catch (error) {
      if (error instanceof SignedPushApiError && error.status === 404) return undefined;
      throw error;
    }
  }

  async createBlob(base64Content: string): Promise<string> {
    const blob = await this.send(
      "POST /repos/{owner}/{repo}/git/blobs",
      { content: base64Content, encoding: "base64" },
      GitDataShaResponseSchema,
    );
    return blob.sha;
  }

  async createTree(props: { baseTree: string | undefined; entries: TreeEntry[] }): Promise<string> {
    const tree = await this.send(
      "POST /repos/{owner}/{repo}/git/trees",
      GitDataTreeRequestSchema.parse(props),
      GitDataShaResponseSchema,
    );
    return tree.sha;
  }

  async createCommit(props: { message: string; tree: string; parents: string[] }): Promise<CreatedCommit> {
    const commit = await this.send(
      "POST /repos/{owner}/{repo}/git/commits",
      { message: props.message, tree: props.tree, parents: props.parents },
      GitDataCommitResponseSchema,
    );
    return { sha: commit.sha, verified: commit.verification.verified, reason: commit.verification.reason };
  }

  async fastForwardBranch(branch: string, sha: string): Promise<void> {
    await this.moveRef(branch, () =>
      this.send(`PATCH /repos/{owner}/{repo}/git/refs/heads/${this.refPath(branch)}`, { sha, force: false }, GitDataRefResponseSchema),
    );
  }

  async createBranch(branch: string, sha: string): Promise<void> {
    await this.moveRef(branch, () =>
      this.send("POST /repos/{owner}/{repo}/git/refs", { ref: `refs/heads/${branch}`, sha }, GitDataRefResponseSchema),
    );
  }

  private async moveRef(branch: string, request: () => Promise<unknown>): Promise<void> {
    try {
      await request();
    } catch (error) {
      if (error instanceof SignedPushApiError && error.status === 422) {
        throw new SignedPushNotFastForwardError({ branch, detail: error.message });
      }
      throw error;
    }
  }

  private refPath(branch: string): string {
    return branch.split("/").map(encodeURIComponent).join("/");
  }

  private async send<T>(route: string, params: Record<string, unknown>, schema: z.ZodType<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        const response = await this.octokit.request(route, { owner: this.props.owner, repo: this.props.repo, ...params });
        return schema.parse(response.data);
      } catch (error) {
        const failure = GitDataRequestFailureSchema.safeParse(error);
        const status = failure.success ? failure.data.status : undefined;
        const waitSeconds = failure.success ? this.retryAfterSeconds(failure.data.response?.headers ?? {}) : undefined;
        if ((status === 403 || status === 429) && waitSeconds !== undefined && attempt < this.maxAttempts) {
          await new Promise((resolve) => globalThis.setTimeout(resolve, waitSeconds * 1000));
          continue;
        }
        const message = failure.success ? failure.data.message : error instanceof Error ? error.message : String(error);
        throw new SignedPushApiError({
          request: route.replace("{owner}", this.props.owner).replace("{repo}", this.props.repo),
          status,
          message: message.split(this.props.token).join("[redacted]"),
        });
      }
    }
  }

  private retryAfterSeconds(headers: Record<string, unknown>): number | undefined {
    const seconds = Number(headers["retry-after"]);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
  }
}
