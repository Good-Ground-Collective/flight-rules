import type { z } from "zod";
import type { GitCommitReader, RangeCommit } from "./commit-reader/git-commit-reader.js";
import type { GitDataApi } from "./git-data-api/git-data-api.js";
import {
  GitDataSignedPusherPropsSchema,
  type GitDataSignedPusherProps,
} from "./git-data-signed-pusher.schema.js";
import { OctokitGitDataApi } from "./git-data-api/octokit-git-data-api.js";
import { ProcessGitCommitReader } from "./commit-reader/process-git-commit-reader.js";
import {
  SignedPushBlobTooLargeError,
  SignedPushForeignAuthorError,
  SignedPushLocalBranchMovedError,
  SignedPushLocalSyncError,
  SignedPushNotFastForwardError,
  SignedPushTreeMismatchError,
  SignedPushUnsignedError,
} from "./signed-push-errors.js";
import type { SignedPushResult } from "./signed-push-result.schema.js";
import { SignedPushSpecSchema, type SignedPushSpec } from "./signed-push-spec.schema.js";
import type { SignedPusher } from "./signed-pusher.js";
import type { TreeChange } from "./commit-reader/tree-change.schema.js";
import type { TreeEntry } from "./git-data-api/tree-entry.schema.js";

interface PlannedCommit extends RangeCommit {
  changes: TreeChange[];
}

/**
 * Pushes as the app by recreating each local commit through GitHub's Git Data
 * API with no author or committer, which is the only way GitHub signs an
 * app's commit. Every recreated commit must come back verified before the
 * branch moves, and the branch moves once, as a fast-forward. The local
 * branch is then reset to the commit GitHub made, so the app's own pushes
 * leave nothing unpushed and nothing diverged.
 */
export class GitDataSignedPusher implements SignedPusher {
  private readonly props: z.output<typeof GitDataSignedPusherPropsSchema>;
  private readonly reader: GitCommitReader;
  private readonly blobLimitBytes = 50 * 1024 * 1024;
  private readonly submoduleMode = "160000";

  constructor(props: GitDataSignedPusherProps) {
    this.props = GitDataSignedPusherPropsSchema.parse(props);
    this.reader = new ProcessGitCommitReader({ cwd: this.props.cwd, env: this.props.env });
  }

  async push(spec: SignedPushSpec): Promise<SignedPushResult> {
    const { branch, remote, setUpstream } = SignedPushSpecSchema.parse(spec);
    const bot = await this.props.app.commitIdentity();
    const repository = await this.reader.repositoryOf(remote);
    const token = await this.props.app.installationToken(`${repository.owner}/${repository.name}`);
    const api = new OctokitGitDataApi({ token, owner: repository.owner, repo: repository.name });

    const localHead = await this.reader.headSha();
    const remoteHead = await api.branchHead(branch);
    if (remoteHead !== undefined) await this.requireFastForward({ remote, branch, remoteHead, localHead });

    const range = await this.reader.commitRange({ remote, remoteHead });
    const plan = await this.plan(range, bot.email);

    const created = new Map<string, string>();
    for (const commit of plan) created.set(commit.sha, await this.recreate(api, commit, created));

    const head = created.get(localHead) ?? localHead;
    if (head !== remoteHead) {
      if (remoteHead === undefined) await api.createBranch(branch, head);
      else await api.fastForwardBranch(branch, head);
    }

    await this.resetLocal({ remote, branch, head, localHead, setUpstream });
    return {
      branch,
      remote,
      setUpstream,
      head,
      commits: plan.map((commit) => ({ local: commit.sha, remote: created.get(commit.sha) ?? commit.sha })),
    };
  }

  private async requireFastForward(props: { remote: string; branch: string; remoteHead: string; localHead: string }): Promise<void> {
    await this.reader.fetchBranch(props.remote, props.branch);
    if (!(await this.reader.isAncestor(props.remoteHead, props.localHead))) {
      throw new SignedPushNotFastForwardError({
        branch: props.branch,
        detail: `${props.remote}/${props.branch} at ${props.remoteHead} is not an ancestor of the local head ${props.localHead}`,
      });
    }
  }

  private async plan(range: RangeCommit[], botEmail: string): Promise<PlannedCommit[]> {
    const planned: PlannedCommit[] = [];
    for (const commit of range) {
      const author = await this.reader.authorEmail(commit.sha);
      if (author.toLowerCase() !== botEmail.toLowerCase()) {
        throw new SignedPushForeignAuthorError({ commit: commit.sha, author, botEmail });
      }

      const changes = await this.reader.changesOf({ commit: commit.sha, firstParent: commit.parents[0] });
      for (const change of changes) await this.requireWithinBlobLimit(commit.sha, change);
      planned.push({ ...commit, changes });
    }
    return planned;
  }

  private async requireWithinBlobLimit(commit: string, change: TreeChange): Promise<void> {
    if (change.newMode === "000000" || change.newMode === this.submoduleMode) return;
    const bytes = await this.reader.blobSize(change.newSha);
    if (bytes > this.blobLimitBytes) {
      throw new SignedPushBlobTooLargeError({ path: change.path, commit, bytes, limitBytes: this.blobLimitBytes });
    }
  }

  private async recreate(api: GitDataApi, commit: PlannedCommit, created: Map<string, string>): Promise<string> {
    const expectedTree = await this.reader.treeOf(commit.sha);
    const firstParent = commit.parents[0];
    const baseTree = firstParent === undefined ? undefined : await this.reader.treeOf(firstParent);

    const entries: TreeEntry[] = [];
    for (const change of commit.changes) entries.push(await this.entryFor(api, change));

    const tree = entries.length === 0 && baseTree !== undefined ? baseTree : await api.createTree({ baseTree, entries });
    if (tree !== expectedTree) {
      throw new SignedPushTreeMismatchError({ commit: commit.sha, expected: expectedTree, actual: tree });
    }

    const message = await this.reader.messageOf(commit.sha);
    const parents = commit.parents.map((parent) => created.get(parent) ?? parent);
    const recreated = await api.createCommit({ message, tree, parents });
    if (!recreated.verified) throw new SignedPushUnsignedError({ commit: commit.sha, reason: recreated.reason });
    return recreated.sha;
  }

  private async entryFor(api: GitDataApi, change: TreeChange): Promise<TreeEntry> {
    if (change.newMode === "000000") {
      return {
        path: change.path,
        mode: change.oldMode,
        type: change.oldMode === this.submoduleMode ? "commit" : "blob",
        sha: null,
      };
    }
    if (change.newMode === this.submoduleMode) {
      return { path: change.path, mode: change.newMode, type: "commit", sha: change.newSha };
    }

    const content = await this.reader.blobContent(change.newSha);
    const text = this.asText(content);
    if (text !== undefined) return { path: change.path, mode: change.newMode, type: "blob", content: text };
    const sha = await api.createBlob(content.toString("base64"));
    return { path: change.path, mode: change.newMode, type: "blob", sha };
  }

  private asText(content: Buffer): string | undefined {
    if (content.length === 0 || content.includes(0)) return undefined;
    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(content);
    } catch {
      return undefined;
    }
  }

  private async resetLocal(props: {
    remote: string;
    branch: string;
    head: string;
    localHead: string;
    setUpstream: boolean;
  }): Promise<void> {
    try {
      await this.reader.fetchBranch(props.remote, props.branch);
    } catch (error) {
      throw new SignedPushLocalSyncError({
        remote: props.remote,
        branch: props.branch,
        pushedHead: props.head,
        cause: error instanceof Error ? error.message : String(error),
      });
    }
    if (props.head !== props.localHead) {
      const reset = await this.reader.resetBranch({ branch: props.branch, next: props.head, previous: props.localHead });
      if (!reset) {
        throw new SignedPushLocalBranchMovedError({ remote: props.remote, branch: props.branch, pushedHead: props.head });
      }
    }
    if (props.setUpstream) await this.reader.setUpstream({ remote: props.remote, branch: props.branch });
  }
}
