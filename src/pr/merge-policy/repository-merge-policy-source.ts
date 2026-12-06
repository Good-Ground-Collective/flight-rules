import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { z } from 'zod'
import { MergePolicySchema, type MergePolicy } from './merge-policy.schema.js'

const run = promisify(execFile)

export const mergePolicyPath = '.github/agent-merge-policy.json'

/** Reads git objects at a pinned ref; never the working tree. */
export interface MergePolicyGit {
  /** Output of `git ls-tree <ref> -- <path>`; empty when the path is absent at the ref. */
  lsTree(input: { cwd: string; ref: string; path: string }): Promise<string>
  /** Contents of `git show <ref>:<path>`. */
  show(input: { cwd: string; ref: string; path: string }): Promise<string>
  /** Fetches `<branch>` into `refs/remotes/origin/<branch>` with an explicit refspec, so the ref moves whatever `remote.origin.fetch` covers. */
  fetch(input: { cwd: string; branch: string }): Promise<void>
  /** Output of `git remote get-url origin`. */
  originUrl(input: { cwd: string }): Promise<string>
}

export class ExecMergePolicyGit implements MergePolicyGit {
  async lsTree({ cwd, ref, path }: { cwd: string; ref: string; path: string }): Promise<string> {
    return (await run('git', ['ls-tree', '-z', ref, '--', path], { cwd })).stdout
  }

  async show({ cwd, ref, path }: { cwd: string; ref: string; path: string }): Promise<string> {
    return (await run('git', ['show', `${ref}:${path}`], { cwd, maxBuffer: 1_000_000 })).stdout
  }

  async fetch({ cwd, branch }: { cwd: string; branch: string }): Promise<void> {
    await run('git', ['fetch', 'origin', `+refs/heads/${branch}:refs/remotes/origin/${branch}`], { cwd })
  }

  async originUrl({ cwd }: { cwd: string }): Promise<string> {
    return (await run('git', ['remote', 'get-url', 'origin'], { cwd })).stdout.trim()
  }
}

const PropsSchema = z.object({
  cwd: z.string().min(1),
  defaultBranch: z.string().min(1),
  git: z.custom<MergePolicyGit>((value) => typeof value === 'object' && value !== null).default(() => new ExecMergePolicyGit()),
})

export type RepositoryMergePolicySourceProps = z.input<typeof PropsSchema>

export interface LoadedMergePolicy {
  policy: MergePolicy
  /** Set when the file could not be trusted and the policy fell back to `mode: "never"`. */
  warning: string | null
}

export interface ReadMergePolicyOptions {
  /** Fetches `origin/<default branch>` first, so a stale local ref cannot authorize a write; a failed fetch disables merging. */
  refresh?: boolean
}

/** Reads the merge policy pinned to the default branch. */
export interface MergePolicySource {
  read(options?: ReadMergePolicyOptions): Promise<LoadedMergePolicy>
  /** The lowercased `host/owner/name` the `origin` remote points at, or null when it cannot be read or names no host (a local path, say). */
  originRepository(): Promise<string | null>
}

/** Reads the merge policy from `origin/<default branch>`, so a PR branch or local edit cannot loosen it. */
export class RepositoryMergePolicySource implements MergePolicySource {
  private readonly props: z.output<typeof PropsSchema>

  constructor(props: RepositoryMergePolicySourceProps) {
    this.props = PropsSchema.parse(props)
  }

  async originRepository(): Promise<string | null> {
    let url: string
    try {
      url = await this.props.git.originUrl({ cwd: this.props.cwd })
    } catch {
      return null
    }
    const match =
      /^(?:https?|ssh|git):\/\/(?:[^@/\s]+@)?([^/:\s]+)(?::\d+)?\/([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url) ??
      /^(?:[^@/\s]+@)?([^/:\s]+):([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url)
    return match ? `${match[1]}/${match[2]}/${match[3]}`.toLowerCase() : null
  }

  async read(options: ReadMergePolicyOptions = {}): Promise<LoadedMergePolicy> {
    const { cwd, defaultBranch, git } = this.props
    const ref = `refs/remotes/origin/${defaultBranch}`
    const input = { cwd, ref, path: mergePolicyPath }
    const never = MergePolicySchema.parse({ v: 1 })
    const fallback = (warning: string): LoadedMergePolicy => ({ policy: never, warning })

    if (options.refresh === true) {
      try {
        await git.fetch({ cwd, branch: defaultBranch })
      } catch (error) {
        return fallback(`could not refresh ${ref}: ${error instanceof Error ? error.message : String(error)}; merging is disabled`)
      }
    }

    let contents: string
    try {
      const tree = await git.lsTree(input)
      if (!tree) return { policy: never, warning: null }
      if (!/^100(?:644|755) blob [a-f0-9]+\t/.test(tree)) {
        return fallback(`${mergePolicyPath} at ${ref} is not a regular file; merging is disabled`)
      }
      contents = await git.show(input)
    } catch (error) {
      return fallback(`could not read ${mergePolicyPath} at ${ref}: ${error instanceof Error ? error.message : String(error)}; merging is disabled`)
    }

    let json: unknown
    try {
      json = JSON.parse(contents)
    } catch {
      return fallback(`${mergePolicyPath} at ${ref} is not valid JSON; merging is disabled`)
    }
    const parsed = MergePolicySchema.safeParse(json)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      return fallback(`${mergePolicyPath} at ${ref} is invalid (${issue?.path.join('.') || 'root'}: ${issue?.message}); merging is disabled`)
    }
    return { policy: parsed.data, warning: null }
  }
}
