import { z } from 'zod';
import { type MergePolicy } from './merge-policy.schema.js';
export declare const mergePolicyPath = ".github/agent-merge-policy.json";
/** Reads git objects at a pinned ref; never the working tree. */
export interface MergePolicyGit {
    /** Output of `git ls-tree <ref> -- <path>`; empty when the path is absent at the ref. */
    lsTree(input: {
        cwd: string;
        ref: string;
        path: string;
    }): Promise<string>;
    /** Contents of `git show <ref>:<path>`. */
    show(input: {
        cwd: string;
        ref: string;
        path: string;
    }): Promise<string>;
    /** Fetches `<branch>` into `refs/remotes/origin/<branch>` with an explicit refspec, so the ref moves whatever `remote.origin.fetch` covers. */
    fetch(input: {
        cwd: string;
        branch: string;
    }): Promise<void>;
    /** Output of `git remote get-url origin`. */
    originUrl(input: {
        cwd: string;
    }): Promise<string>;
}
export declare class ExecMergePolicyGit implements MergePolicyGit {
    lsTree({ cwd, ref, path }: {
        cwd: string;
        ref: string;
        path: string;
    }): Promise<string>;
    show({ cwd, ref, path }: {
        cwd: string;
        ref: string;
        path: string;
    }): Promise<string>;
    fetch({ cwd, branch }: {
        cwd: string;
        branch: string;
    }): Promise<void>;
    originUrl({ cwd }: {
        cwd: string;
    }): Promise<string>;
}
declare const PropsSchema: z.ZodObject<{
    cwd: z.ZodString;
    defaultBranch: z.ZodString;
    git: z.ZodDefault<z.ZodCustom<MergePolicyGit, MergePolicyGit>>;
}, z.core.$strip>;
export type RepositoryMergePolicySourceProps = z.input<typeof PropsSchema>;
export interface LoadedMergePolicy {
    policy: MergePolicy;
    /** Set when the file could not be trusted and the policy fell back to `mode: "never"`. */
    warning: string | null;
}
export interface ReadMergePolicyOptions {
    /** Fetches `origin/<default branch>` first, so a stale local ref cannot authorize a write; a failed fetch disables merging. */
    refresh?: boolean;
}
/** Reads the merge policy pinned to the default branch. */
export interface MergePolicySource {
    read(options?: ReadMergePolicyOptions): Promise<LoadedMergePolicy>;
    /** The lowercased `host/owner/name` the `origin` remote points at, or null when it cannot be read or names no host (a local path, say). */
    originRepository(): Promise<string | null>;
}
/** Reads the merge policy from `origin/<default branch>`, so a PR branch or local edit cannot loosen it. */
export declare class RepositoryMergePolicySource implements MergePolicySource {
    private readonly props;
    constructor(props: RepositoryMergePolicySourceProps);
    originRepository(): Promise<string | null>;
    read(options?: ReadMergePolicyOptions): Promise<LoadedMergePolicy>;
}
export {};
