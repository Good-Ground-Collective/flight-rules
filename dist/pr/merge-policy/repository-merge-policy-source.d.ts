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
/** Reads the merge policy from `origin/<default branch>`, so a PR branch or local edit cannot loosen it. */
export declare class RepositoryMergePolicySource {
    private readonly props;
    constructor(props: RepositoryMergePolicySourceProps);
    read(): Promise<LoadedMergePolicy>;
}
export {};
