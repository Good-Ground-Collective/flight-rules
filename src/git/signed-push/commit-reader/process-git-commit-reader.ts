import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { z } from "zod";
import { GitRemoteUrlSchema } from "../../remote-url/git-remote-url.schema.js";
import type { GitCommitReader, RangeCommit } from "./git-commit-reader.js";
import {
  ProcessGitCommitReaderPropsSchema,
  type ProcessGitCommitReaderProps,
} from "./process-git-commit-reader.schema.js";
import { BlobSizeSchema } from "./blob-size.schema.js";
import { DiffTreeRecordSchema } from "./diff-tree-record.schema.js";
import { RangeCommitLineSchema } from "./range-commit-line.schema.js";
import type { TreeChange } from "./tree-change.schema.js";

/** Reads commits by running git in the launch checkout. */
export class ProcessGitCommitReader implements GitCommitReader {
  private readonly props: z.output<typeof ProcessGitCommitReaderPropsSchema>;
  private readonly execFile = promisify(execFile);
  private readonly maxBufferBytes = 256 * 1024 * 1024;

  constructor(props: ProcessGitCommitReaderProps) {
    this.props = ProcessGitCommitReaderPropsSchema.parse(props);
  }

  async repositoryOf(remote: string): Promise<{ owner: string; name: string }> {
    const url = await this.text(["config", "--get", `remote.${remote}.url`]);
    const parsed = GitRemoteUrlSchema.parse(url);
    return { owner: parsed.owner, name: parsed.name };
  }

  headSha(): Promise<string> {
    return this.text(["rev-parse", "HEAD"]);
  }

  async fetchBranch(remote: string, branch: string): Promise<void> {
    await this.run(["fetch", remote, `+refs/heads/${branch}:refs/remotes/${remote}/${branch}`]);
  }

  async isAncestor(ancestor: string, descendant: string): Promise<boolean> {
    try {
      await this.run(["merge-base", "--is-ancestor", ancestor, descendant]);
      return true;
    } catch {
      return false;
    }
  }

  async commitRange(props: { remote: string; remoteHead: string | undefined }): Promise<RangeCommit[]> {
    const range = ["HEAD", "--not", `--remotes=${props.remote}`];
    if (props.remoteHead !== undefined) range.push(`^${props.remoteHead}`);
    const listing = await this.text(["rev-list", "--reverse", "--topo-order", "--parents", ...range]);
    return listing
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => RangeCommitLineSchema.parse(line));
  }

  authorEmail(commit: string): Promise<string> {
    return this.text(["log", "-1", "--format=%ae", commit]);
  }

  treeOf(commit: string): Promise<string> {
    return this.text(["rev-parse", `${commit}^{tree}`]);
  }

  async changesOf(props: { commit: string; firstParent: string | undefined }): Promise<TreeChange[]> {
    const base = ["diff-tree", "-r", "-z", "--no-renames", "--no-commit-id"];
    const args =
      props.firstParent === undefined ? [...base, "--root", props.commit] : [...base, props.firstParent, props.commit];
    const tokens = (await this.run(args)).toString("utf8").split("\0").filter((token) => token !== "");
    const changes: TreeChange[] = [];
    for (let index = 0; index + 1 < tokens.length; index += 2) {
      changes.push(DiffTreeRecordSchema.parse([tokens[index], tokens[index + 1]]));
    }
    return changes;
  }

  async blobSize(sha: string): Promise<number> {
    return BlobSizeSchema.parse(await this.text(["cat-file", "-s", sha]));
  }

  blobContent(sha: string): Promise<Buffer> {
    return this.run(["cat-file", "blob", sha]);
  }

  async messageOf(commit: string): Promise<string> {
    const raw = (await this.run(["cat-file", "commit", commit])).toString("utf8");
    const separator = raw.indexOf("\n\n");
    return separator === -1 ? "" : raw.slice(separator + 2);
  }

  async resetBranch(props: { branch: string; next: string; previous: string }): Promise<boolean> {
    try {
      await this.run(["update-ref", `refs/heads/${props.branch}`, props.next, props.previous]);
      return true;
    } catch {
      return false;
    }
  }

  async setUpstream(props: { remote: string; branch: string }): Promise<void> {
    await this.run(["branch", `--set-upstream-to=${props.remote}/${props.branch}`, props.branch]);
  }

  private async text(args: string[]): Promise<string> {
    return (await this.run(args)).toString("utf8").trim();
  }

  private async run(args: string[]): Promise<Buffer> {
    const { stdout } = await this.execFile("git", args, {
      cwd: this.props.cwd,
      env: this.props.env,
      encoding: "buffer",
      maxBuffer: this.maxBufferBytes,
    });
    return stdout;
  }
}
