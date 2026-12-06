import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { RepositoryMergePolicySource, type MergePolicyGit } from '../repository-merge-policy-source.js'

const git = promisify(execFile)

class FakeGit implements MergePolicyGit {
  readonly refs: string[] = []
  readonly fetched: string[] = []
  fetchError: Error | null = null
  origin: string | Error = 'git@github.com:o/r.git'
  private readonly tree: string
  private readonly contents: string | Error

  constructor(props: { tree: string; contents?: string | Error }) {
    this.tree = props.tree
    this.contents = props.contents ?? ''
  }
  async lsTree({ ref }: { ref: string }): Promise<string> {
    this.refs.push(ref)
    return this.tree
  }
  async fetch({ branch }: { branch: string }): Promise<void> {
    this.fetched.push(branch)
    if (this.fetchError) throw this.fetchError
  }
  async originUrl(): Promise<string> {
    if (this.origin instanceof Error) throw this.origin
    return this.origin
  }
  async show(): Promise<string> {
    if (this.contents instanceof Error) throw this.contents
    return this.contents
  }
}

const blob = '100644 blob abc123\t.github/agent-merge-policy.json\0'
const source = (git: MergePolicyGit) => new RepositoryMergePolicySource({ cwd: '/repo', defaultBranch: 'main', git })

describe('RepositoryMergePolicySource', () => {
  it('parses the policy from the default branch ref', async () => {
    const contents = JSON.stringify({ v: 1, mode: 'when-ready', reviewer: 'example-review-bot[bot]', method: 'rebase' })
    const git = new FakeGit({ tree: blob, contents })
    const { policy, warning } = await source(git).read()
    expect(git.refs).toEqual(['refs/remotes/origin/main'])
    expect(warning).toBeNull()
    expect(policy).toMatchObject({ mode: 'when-ready', method: 'rebase', deleteBranch: true })
  })

  it('returns never without a warning when the file is absent', async () => {
    expect(await source(new FakeGit({ tree: '' })).read()).toMatchObject({ policy: { mode: 'never' }, warning: null })
  })

  it.each([
    ['invalid JSON', new FakeGit({ tree: blob, contents: '{nope' })],
    ['schema violation', new FakeGit({ tree: blob, contents: JSON.stringify({ v: 1, mode: 'when-ready' }) })],
    ['symlink', new FakeGit({ tree: '120000 blob abc\t.github/agent-merge-policy.json\0' })],
    ['git failure', new FakeGit({ tree: blob, contents: new Error('boom') })],
  ])('returns never with a warning for %s', async (_name, git) => {
    const { policy, warning } = await source(git).read()
    expect(policy.mode).toBe('never')
    expect(warning).toContain('merging is disabled')
  })

  it('fetches the default branch before reading when refresh is set, and not otherwise', async () => {
    const contents = JSON.stringify({ v: 1, mode: 'when-ready', reviewer: 'example-review-bot[bot]' })
    const git = new FakeGit({ tree: blob, contents })
    await source(git).read()
    expect(git.fetched).toEqual([])
    const result = await source(git).read({ refresh: true })
    expect(git.fetched).toEqual(['main'])
    expect(result.policy.mode).toBe('when-ready')
  })

  it('returns never with a warning when the refresh fetch fails', async () => {
    const git = new FakeGit({ tree: blob, contents: JSON.stringify({ v: 1, mode: 'when-ready', reviewer: 'x' }) })
    git.fetchError = new Error('offline')
    const { policy, warning } = await source(git).read({ refresh: true })
    expect(policy.mode).toBe('never')
    expect(warning).toContain('offline')
  })

  it.each([
    ['git@github.com:o/r.git', 'github.com/o/r'],
    ['https://github.com/O/R', 'github.com/o/r'],
    ['https://github.com/o/r.git/', 'github.com/o/r'],
    ['ssh://git@github.com:22/o/r.git', 'github.com/o/r'],
    ['https://other.example/o/r.git', 'other.example/o/r'],
    ['/tmp/o/r', null],
    ['../o/r', null],
    ['not a url', null],
  ])('reads the origin repository from %s', async (url, expected) => {
    const git = new FakeGit({ tree: blob })
    git.origin = url
    expect(await source(git).originRepository()).toBe(expected)
  })

  it('returns a null origin repository when the remote cannot be read', async () => {
    const git = new FakeGit({ tree: blob })
    git.origin = new Error('no such remote')
    expect(await source(git).originRepository()).toBeNull()
  })

  it('refreshes origin/<default branch> whatever remote.origin.fetch covers, and is not shadowed by a local origin/<branch>', async () => {
    const root = await mkdtemp(join(tmpdir(), 'merge-policy-'))
    try {
      const run = (cwd: string, ...args: string[]) => git('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd })
      const upstream = join(root, 'upstream')
      const clone = join(root, 'clone')
      await mkdir(join(upstream, '.github'), { recursive: true })
      await run(upstream, 'init', '-q', '-b', 'main')
      await writeFile(join(upstream, '.github/agent-merge-policy.json'), JSON.stringify({ v: 1 }))
      await run(upstream, 'add', '.')
      await run(upstream, 'commit', '-qm', 'never')
      await run(root, 'clone', '-q', upstream, clone)
      await run(clone, 'config', 'remote.origin.fetch', '+refs/heads/other:refs/remotes/origin/other')
      await writeFile(join(upstream, '.github/agent-merge-policy.json'), JSON.stringify({ v: 1, mode: 'when-ready', reviewer: 'x' }))
      await run(upstream, 'commit', '-qam', 'when-ready')
      const { policy } = await new RepositoryMergePolicySource({ cwd: clone, defaultBranch: 'main' }).read({ refresh: true })
      expect(policy.mode).toBe('when-ready')

      await writeFile(join(upstream, '.github/agent-merge-policy.json'), JSON.stringify({ v: 1 }))
      await run(upstream, 'commit', '-qam', 'never again')
      await run(clone, 'branch', 'origin/main', 'refs/remotes/origin/main')
      const shadowed = await new RepositoryMergePolicySource({ cwd: clone, defaultBranch: 'main' }).read({ refresh: true })
      expect(shadowed.policy.mode).toBe('never')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
