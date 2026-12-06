import { describe, expect, it } from 'vitest'
import { RepositoryMergePolicySource, type MergePolicyGit } from '../repository-merge-policy-source.js'

class FakeGit implements MergePolicyGit {
  readonly refs: string[] = []
  readonly fetched: string[] = []
  fetchError: Error | null = null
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
    expect(git.refs).toEqual(['origin/main'])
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
})
