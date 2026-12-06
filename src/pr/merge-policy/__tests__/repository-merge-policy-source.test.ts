import { describe, expect, it } from 'vitest'
import { RepositoryMergePolicySource, type MergePolicyGit } from '../repository-merge-policy-source.js'

class FakeGit implements MergePolicyGit {
  readonly refs: string[] = []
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
})
