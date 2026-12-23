import { existsSync } from 'node:fs'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DefaultPullRequestBuilder, type PullRequestTemplate } from '../../../git/pr-template/pr-template.js'
import { FindingRecordSchema } from '../../../code-review/review.schema.js'
import { JsonReviewCodec } from '../../../code-review/review-codec.js'
import { GhPullRequestHost } from '../gh-pull-request-host.js'
import type { ExecFileFn } from '../exec-file.js'
import { GitHubIssueRefCodec } from '../../../git/issue-ref/github-issue-ref-codec.js'

const template: PullRequestTemplate = {
  type: 'feat',
  scope: 'KAN-31',
  description: 'add pr create',
  whatWasChanged: ['a'],
  whyWasItChanged: 'Adds the command.',
  baseBranch: 'main',
  headBranch: 'feat/KAN-31-pr-create-command',
  reviewers: [],
  labels: [],
}

const bodyFileArg = (args: readonly string[]): string => {
  const index = args.indexOf('--body-file')
  const path = args[index + 1]
  if (path === undefined) throw new Error('--body-file not found in args')
  return path
}

describe('GhPullRequestHost.createPullRequest', () => {
  let execFileFn: ExecFileFn & ReturnType<typeof vi.fn>
  let calls: [string, readonly string[]][]
  let bodyFileContents: string[]

  beforeEach(() => {
    calls = []
    bodyFileContents = []
    execFileFn = vi.fn(async (file: string, args: readonly string[]) => {
      calls.push([file, args])
      const bodyFileIndex = args.indexOf('--body-file')
      if (bodyFileIndex !== -1) {
        const path = args[bodyFileIndex + 1]
        if (path !== undefined) bodyFileContents.push(await readFile(path, 'utf8'))
      }
      return { stdout: 'https://github.com/o/r/pull/42\n', stderr: '' }
    })
  })

  it('invokes gh pr create with repo, base, head, title, and a body-file holding the rendered body', async () => {
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    const result = await host.createPullRequest(template)

    const [file, args] = calls[0] as [string, readonly string[]]
    expect(file).toBe('gh')
    expect(args).toEqual([
      'pr', 'create',
      '--repo', 'o/r',
      '--base', 'main',
      '--head', 'feat/KAN-31-pr-create-command',
      '--title', 'feat(KAN-31): add pr create',
      '--body-file', bodyFileArg(args),
    ])
    expect(bodyFileContents).toEqual([
      '## What Was Changed\n\n- a\n\n## Why Was It Changed\n\nAdds the command.',
    ])

    expect(result).toEqual({ number: 42, url: 'https://github.com/o/r/pull/42' })
  })

  it('removes the temp body file after the call completes', async () => {
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    await host.createPullRequest(template)

    const bodyFile = bodyFileArg((calls[0] as [string, readonly string[]])[1])
    await expect(readFile(bodyFile, 'utf8')).rejects.toThrow()
  })

  it('passes --label as a repeated flag, in order', async () => {
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    await host.createPullRequest({ ...template, labels: ['wave-1', 'wave-2'] })

    const [, args] = calls[0] as [string, readonly string[]]
    const labelIndex = args.indexOf('--label')
    expect(args.slice(labelIndex, labelIndex + 4)).toEqual(['--label', 'wave-1', '--label', 'wave-2'])
  })

  it('passes --attach flags straight through to gh', async () => {
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    await host.createPullRequest(template, { attach: ['./before.png#Before', './after.png#After'] })

    const [, args] = calls[0] as [string, readonly string[]]
    const attachIndex = args.indexOf('--attach')
    expect(args.slice(attachIndex, attachIndex + 4)).toEqual([
      '--attach', './before.png#Before',
      '--attach', './after.png#After',
    ])
  })

  describe('under the app identity', () => {
    const appHost = () => new GhPullRequestHost({ repo: 'o/r', execFileFn, githubToken: async () => 'ghs_installation' })
    const attachCalls = () => calls.filter(([, args]) => args.includes('--attach'))

    it('opens the pull request without --attach and uploads every file afterwards in one owner call', async () => {
      const optionsSeen: unknown[] = []
      execFileFn.mockImplementation(async (file: string, args: readonly string[], options?: unknown) => {
        calls.push([file, args])
        optionsSeen.push(options)
        return { stdout: 'https://github.com/o/r/pull/42\n', stderr: '' }
      })

      const result = await appHost().createPullRequest(template, { attach: ['./a.png#A', './b.png#B'] })

      const [, createArgs] = calls[0] as [string, readonly string[]]
      expect(createArgs.slice(0, 2)).toEqual(['pr', 'create'])
      expect(createArgs).not.toContain('--attach')
      expect(optionsSeen[0]).toBeUndefined()
      expect(calls.slice(1).map(([file, args]) => [file, args.filter((arg) => !arg.endsWith('body.md'))])).toEqual([
        ['gh', ['pr', 'edit', '42', '--repo', 'o/r', '--body-file', '--attach', './a.png#A', '--attach', './b.png#B']],
      ])
      expect(optionsSeen.slice(1)).toEqual([{ asOwner: true }])
      expect(result).toEqual({ number: 42, url: 'https://github.com/o/r/pull/42' })
    })

    it('passes the rendered body through --body-file on the single upload and removes the temp file afterwards', async () => {
      const rendered = new DefaultPullRequestBuilder().build(template).body
      const seen: Array<{ file: string; contents: string }> = []
      execFileFn.mockImplementation(async (file: string, args: readonly string[]) => {
        calls.push([file, args])
        if (args.includes('--attach')) {
          const bodyFile = args[args.indexOf('--body-file') + 1] as string
          seen.push({ file: bodyFile, contents: await readFile(bodyFile, 'utf8') })
        }
        return { stdout: 'https://github.com/o/r/pull/42\n', stderr: '' }
      })

      await appHost().createPullRequest(template, { attach: ['./a.png#A', './b.png#B'] })

      expect(seen).toHaveLength(1)
      for (const { file, contents } of seen) {
        expect(contents).toBe(rendered)
        expect(existsSync(file)).toBe(false)
      }
    })

    it('keeps the pull request, lists every file unsent with the reason and still requests reviewers when the upload fails', async () => {
      execFileFn.mockImplementation(async (file: string, args: readonly string[]) => {
        calls.push([file, args])
        if (args.includes('--attach')) {
          const error: Error & { stderr?: string } = new Error('failed')
          error.stderr = 'gh: not logged in\n'
          throw error
        }
        return { stdout: 'https://github.com/o/r/pull/42\n', stderr: '' }
      })

      const result = await appHost().createPullRequest(
        { ...template, reviewers: ['alice'] },
        { attach: ['./a.png#A', './b.png#B'] },
      )

      expect(result).toEqual({
        number: 42,
        url: 'https://github.com/o/r/pull/42',
        unsentAttachments: [
          { attachment: './a.png#A', reason: 'gh: not logged in' },
          { attachment: './b.png#B', reason: 'gh: not logged in' },
        ],
      })
      expect(attachCalls()).toHaveLength(1)
      expect(calls.at(-1)).toEqual(['gh', ['pr', 'edit', 'https://github.com/o/r/pull/42', '--add-reviewer', 'alice']])
    })

    it('makes no upload call when there is nothing to attach', async () => {
      await appHost().createPullRequest(template)
      expect(attachCalls()).toHaveLength(0)
      expect(calls).toHaveLength(1)
    })
  })

  describe('as the owner', () => {
    it('passes --attach to gh pr create and makes no separate upload', async () => {
      const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
      const result = await host.createPullRequest(template, { attach: ['./a.png#A'] })

      expect(calls).toHaveLength(1)
      expect((calls[0] as [string, readonly string[]])[1]).toContain('--attach')
      expect(result).toEqual({ number: 42, url: 'https://github.com/o/r/pull/42' })
    })
  })

  it('requests each reviewer with a separate gh pr edit call after creation', async () => {
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    await host.createPullRequest({ ...template, reviewers: ['alice', 'bob'] })

    expect(calls[1]).toEqual(['gh', ['pr', 'edit', 'https://github.com/o/r/pull/42', '--add-reviewer', 'alice']])
    expect(calls[2]).toEqual(['gh', ['pr', 'edit', 'https://github.com/o/r/pull/42', '--add-reviewer', 'bob']])
  })

  it('still resolves when a reviewer request fails (best-effort, e.g. a self-review)', async () => {
    execFileFn.mockImplementation(async (file: string, args: readonly string[]) => {
      calls.push([file, args])
      if (args[0] === 'pr' && args[1] === 'edit') throw new Error('cannot request review from the author')
      return { stdout: 'https://github.com/o/r/pull/42\n', stderr: '' }
    })
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })

    await expect(host.createPullRequest({ ...template, reviewers: ['self'] })).resolves.toEqual({
      number: 42,
      url: 'https://github.com/o/r/pull/42',
    })
  })

  it('skips reviewer calls when none are provided', async () => {
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    await host.createPullRequest(template)
    expect(calls).toHaveLength(1)
  })

  it('returns the created PR when a partial upload leaves gh non-zero but the URL already printed', async () => {
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    execFileFn.mockImplementation(async (file: string, args: readonly string[]) => {
      calls.push([file, args])
      const error: Error & { stdout?: string; stderr?: string } = new Error('gh: attachment upload failed')
      error.stdout = 'https://github.com/o/r/pull/42\n'
      error.stderr = 'failed to upload ./before.png'
      throw error
    })
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })

    await expect(host.createPullRequest(template)).resolves.toEqual({
      number: 42,
      url: 'https://github.com/o/r/pull/42',
    })
    expect(stderrSpy).toHaveBeenCalledWith('failed to upload ./before.png')
    stderrSpy.mockRestore()
  })

  it('rethrows when the failure carries no parseable PR URL', async () => {
    execFileFn.mockImplementation(async (file: string, args: readonly string[]) => {
      calls.push([file, args])
      const error: Error & { stdout?: string; stderr?: string } = new Error('gh: not authenticated')
      error.stdout = ''
      error.stderr = 'gh: not authenticated'
      throw error
    })
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    await expect(host.createPullRequest(template)).rejects.toThrow('gh: not authenticated')
  })

  it('rejects construction with a repo not shaped like owner/repo', () => {
    expect(() => new GhPullRequestHost({ repo: 'not-a-repo', execFileFn })).toThrow()
  })
})

describe('GhPullRequestHost.commentOnPullRequest', () => {
  it('invokes gh pr comment with the number, repo, a body-file, and attachments', async () => {
    const calls: [string, readonly string[]][] = []
    const bodyFileContents: string[] = []
    const execFileFn = vi.fn(async (file: string, args: readonly string[]) => {
      calls.push([file, args])
      const bodyFileIndex = args.indexOf('--body-file')
      if (bodyFileIndex !== -1) {
        const path = args[bodyFileIndex + 1]
        if (path !== undefined) bodyFileContents.push(await readFile(path, 'utf8'))
      }
      return { stdout: 'https://github.com/o/r/pull/42#issuecomment-1\n', stderr: '' }
    })
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })

    const result = await host.commentOnPullRequest(42, 'comment body', { attach: ['./clip.webm'] })

    const [file, args] = calls[0] as [string, readonly string[]]
    expect(file).toBe('gh')
    expect(args).toEqual([
      'pr', 'comment', '42', '--repo', 'o/r',
      '--body-file', bodyFileArg(args), '--attach', './clip.webm',
    ])
    expect(bodyFileContents[0]).toBe('comment body')

    expect(result).toEqual({ url: 'https://github.com/o/r/pull/42#issuecomment-1' })
  })

  it('removes the temp body file after the call completes', async () => {
    const calls: [string, readonly string[]][] = []
    const execFileFn = vi.fn(async (file: string, args: readonly string[]) => {
      calls.push([file, args])
      return { stdout: 'https://github.com/o/r/pull/42\n', stderr: '' }
    })
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    await host.commentOnPullRequest(42, 'comment body')

    const bodyFile = bodyFileArg((calls[0] as [string, readonly string[]])[1])
    await expect(readFile(bodyFile, 'utf8')).rejects.toThrow()
  })
})

describe('GhPullRequestHost.editPullRequest', () => {
  it('replaces the title and the body through a body file', async () => {
    const calls: (readonly string[])[] = []
    const bodies: string[] = []
    const execFileFn = vi.fn(async (_file: string, args: readonly string[]) => {
      calls.push(args)
      bodies.push(await readFile(bodyFileArg(args), 'utf8'))
      return { stdout: 'https://github.com/o/r/pull/42\n', stderr: '' }
    })
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })

    expect(await host.editPullRequest(42, { title: 'fix(core): x', body: 'new body' })).toEqual({ number: 42, url: 'https://github.com/o/r/pull/42' })
    expect(calls).toEqual([['pr', 'edit', '42', '--repo', 'o/r', '--title', 'fix(core): x', '--body-file', bodyFileArg(calls[0] ?? [])]])
    expect(bodies).toEqual(['new body'])
  })

  it('changes only the title when no body is given', async () => {
    const execFileFn = vi.fn(async () => ({ stdout: '', stderr: '' }))
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })

    expect(await host.editPullRequest(42, { title: 'fix(core): x' })).toEqual({ number: 42, url: 'https://github.com/o/r/pull/42' })
    expect(execFileFn).toHaveBeenCalledWith('gh', ['pr', 'edit', '42', '--repo', 'o/r', '--title', 'fix(core): x'])
  })
})

const listArgs = [
  'pr', 'list',
  '--repo', 'o/r',
  '--state', 'open',
  '--limit', '200',
  '--json', 'number,url,headRefName,baseRefName,title',
]

const ghPr = (number: number, headRefName: string, title: string) => ({
  number,
  url: `https://github.com/o/r/pull/${number}`,
  headRefName,
  baseRefName: 'main',
  title,
})

const listHost = (prs: unknown[]) => {
  const calls: [string, readonly string[]][] = []
  const execFileFn = vi.fn(async (file: string, args: readonly string[]) => {
    calls.push([file, args])
    return { stdout: JSON.stringify(prs), stderr: '' }
  })
  return { host: new GhPullRequestHost({ repo: 'o/r', execFileFn }), calls }
}

describe('GhPullRequestHost.listOpenPullRequestsForTickets', () => {
  it('runs one gh pr list with the exact argv', async () => {
    const { host, calls } = listHost([])
    await host.listOpenPullRequestsForTickets(['42', '43'])
    expect(calls).toEqual([['gh', listArgs]])
  })

  it('matches a head branch of <type>/<id> or <type>/<id>-slug', async () => {
    const { host } = listHost([ghPr(1, 'feat/42-add-thing', 'unrelated'), ghPr(2, 'fix/43', 'unrelated')])
    const result = await host.listOpenPullRequestsForTickets(['42', '43'])
    expect(result).toEqual([
      { ticket: '42', ...ghPr(1, 'feat/42-add-thing', 'unrelated') },
      { ticket: '43', ...ghPr(2, 'fix/43', 'unrelated') },
    ])
  })

  it('matches a title scope of (<id>) including a breaking-change bang', async () => {
    const { host } = listHost([ghPr(3, 'wip', 'feat(42): add thing'), ghPr(4, 'wip2', 'fix(42)!: break it')])
    const result = await host.listOpenPullRequestsForTickets(['42'])
    expect(result.map((r) => r.number)).toEqual([3, 4])
  })

  it('does not match a ticket id that is a prefix of another', async () => {
    const { host } = listHost([ghPr(1, 'feat/42-x', 'feat(42): x')])
    expect(await host.listOpenPullRequestsForTickets(['4'])).toEqual([])
  })

  it('returns every match when a ticket has more than one open PR', async () => {
    const { host } = listHost([ghPr(1, 'feat/42-a', 'feat(42): a'), ghPr(2, 'fix/42-b', 'fix(42): b')])
    const result = await host.listOpenPullRequestsForTickets(['42'])
    expect(result.map((r) => r.number)).toEqual([1, 2])
  })

  it('returns an empty array when nothing matches', async () => {
    const { host } = listHost([ghPr(1, 'feat/99-x', 'feat(99): x')])
    expect(await host.listOpenPullRequestsForTickets(['42'])).toEqual([])
  })

  it('treats regex metacharacters in the ticket id literally', async () => {
    const { host } = listHost([ghPr(1, 'feat/KAN-31-x', 'feat(KAN-31): x')])
    expect(await host.listOpenPullRequestsForTickets(['K.N-31'])).toEqual([])
  })
})

describe('GhPullRequestHost.listOpenPullRequestsForTickets with qualified ids', () => {
  const webHost = (repo: string, prs: unknown[]) => {
    const execFileFn = vi.fn(async () => ({ stdout: JSON.stringify(prs), stderr: '' }))
    return new GhPullRequestHost({ repo, execFileFn })
  }

  it('matches acme/web#7 to branch fix/7-x in acme/web, case-insensitively, keeping the qualified id', async () => {
    const host = webHost('acme/web', [ghPr(5, 'fix/7-x', 'unrelated')])
    const result = await host.listOpenPullRequestsForTickets(['Acme/Web#7'])
    expect(result).toEqual([{ ticket: 'Acme/Web#7', ...ghPr(5, 'fix/7-x', 'unrelated') }])
  })

  it('falls back to the raw ticket id when the id is not a GitHub issue id', async () => {
    const host = webHost('acme/web', [ghPr(5, 'fix/PROJ-12-x', 'unrelated')])
    const result = await host.listOpenPullRequestsForTickets(['PROJ-12'])
    expect(result.map((r) => [r.ticket, r.number])).toEqual([['PROJ-12', 5]])
  })

  it('propagates an unexpected codec error instead of falling back', async () => {
    const spy = vi.spyOn(GitHubIssueRefCodec.prototype, 'parse').mockImplementation(() => {
      throw new TypeError('boom')
    })
    try {
      const host = webHost('acme/web', [ghPr(5, 'fix/7-x', 'unrelated')])
      await expect(host.listOpenPullRequestsForTickets(['7'])).rejects.toThrow('boom')
    } finally {
      spy.mockRestore()
    }
  })

  it('matches acme/web#7 to a title scope in acme/web', async () => {
    const host = webHost('acme/web', [ghPr(5, 'wip', 'fix(7): x')])
    expect((await host.listOpenPullRequestsForTickets(['acme/web#7'])).map((r) => r.number)).toEqual([5])
  })

  it('does not match acme/web#7 in acme/api', async () => {
    const host = webHost('acme/api', [ghPr(5, 'fix/7-x', 'fix(7): x')])
    expect(await host.listOpenPullRequestsForTickets(['acme/web#7'])).toEqual([])
  })

  it('gives both the local 7 and acme/web#7 the pull request for number 7', async () => {
    const host = webHost('acme/web', [ghPr(5, 'fix/7-x', 'unrelated')])
    const result = await host.listOpenPullRequestsForTickets(['7', 'acme/web#7'])
    expect(result.map((r) => [r.ticket, r.number])).toEqual([['7', 5], ['acme/web#7', 5]])
  })
})

describe('GhPullRequestHost.requestReviewers', () => {
  it('attempts every login with the exact argv and reports each outcome', async () => {
    const calls: [string, readonly string[]][] = []
    const execFileFn = vi.fn(async (file: string, args: readonly string[]) => {
      calls.push([file, args])
      if (args.includes('bob')) {
        const error: Error & { stderr?: string } = new Error('Command failed')
        error.stderr = 'bob is not a collaborator\nsecond line'
        throw error
      }
      return { stdout: '', stderr: '' }
    })
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })

    const result = await host.requestReviewers(7, ['alice', 'bob', 'carol'])

    expect(calls).toEqual([
      ['gh', ['pr', 'edit', '7', '--repo', 'o/r', '--add-reviewer', 'alice']],
      ['gh', ['pr', 'edit', '7', '--repo', 'o/r', '--add-reviewer', 'bob']],
      ['gh', ['pr', 'edit', '7', '--repo', 'o/r', '--add-reviewer', 'carol']],
    ])
    expect(result).toEqual({
      number: 7,
      requested: ['alice', 'carol'],
      failed: [{ login: 'bob', error: 'bob is not a collaborator' }],
    })
  })

  it('falls back to the error message when stderr is absent', async () => {
    const execFileFn = vi.fn(async () => {
      throw new Error('boom')
    })
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    const result = await host.requestReviewers(7, ['alice'])
    expect(result.failed).toEqual([{ login: 'alice', error: 'boom' }])
  })
})

describe('GhPullRequestHost.defaultBranch', () => {
  it('uses a snapshot of the launch environment for subprocesses', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'flight-rules-gh-env-'))
    try {
      const gh = join(directory, 'gh')
      await writeFile(gh, '#!/bin/sh\nprintf "%s" "$FR_FIXTURE"\n')
      await chmod(gh, 0o755)
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        PATH: `${directory}:${process.env.PATH ?? ''}`,
        FR_FIXTURE: 'launch',
      }
      const host = new GhPullRequestHost({ repo: 'o/r', cwd: directory, env })
      env.FR_FIXTURE = 'mutated'

      await expect(host.defaultBranch()).resolves.toBe('launch')
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('reads the default branch name through gh repo view', async () => {
    const execFileFn = vi.fn(async () => ({ stdout: 'main\n', stderr: '' }))
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    expect(await host.defaultBranch()).toBe('main')
    expect(execFileFn).toHaveBeenCalledWith('gh', expect.arrayContaining(['repo', 'view', 'o/r', 'defaultBranchRef']))
  })
})

const findingRecord = FindingRecordSchema.parse({
  v: 1,
  schema_revision: 1,
  finding: {
    id: 'f-0000000001',
    path: 'src/a.ts',
    line: 3,
    label: 'issue',
    type: 'fix',
    blocking: true,
    severity: 'major',
    subject: 'Scope the query',
    discussion: 'Records can cross tenants.',
    details: 'Filter on tenantId.',
    resolved_when: 'The query is scoped.',
  },
  status: 'open',
  evidence: [],
})
const marker = new JsonReviewCodec().finding(findingRecord)

const commentNode = (id: string, login: string | null, body: string, typename = 'User') => ({
  id,
  url: `https://github.com/o/r/pull/9#discussion_${id}`,
  body,
  createdAt: '2026-01-01T00:00:00Z', viewerDidAuthor: false,
  author: login === null ? null : { type: typename, login },
})

const threadNode = (id: string, comments: ReturnType<typeof commentNode>[], extra: Record<string, unknown> = {}, totalCount = comments.length) => ({
  id,
  isResolved: false,
  isOutdated: false,
  path: 'src/a.ts',
  line: 3,
  originalLine: 3,
  comments: { totalCount, nodes: comments },
  ...extra,
})

const page = (nodes: unknown[], endCursor: string | null) =>
  JSON.stringify({
    data: {
      repository: {
        pullRequest: {
          number: 9,
          url: 'https://github.com/o/r/pull/9',
          title: 'feat: x',
          body: 'PR body',
          headRefName: 'feat/x',
          headRefOid: 'abc123',
          baseRefName: 'main',
          author: { login: 'dev' },
          reviewThreads: { pageInfo: { hasNextPage: endCursor !== null, endCursor }, nodes },
        },
      },
    },
  })

describe('GhPullRequestHost.listReviewThreads', () => {
  const hostFor = (pages: string[]) => {
    const calls: (readonly string[])[] = []
    const execFileFn = vi.fn(async (_file: string, args: readonly string[]) => {
      calls.push(args)
      return { stdout: pages[calls.length - 1] ?? '', stderr: '' }
    })
    return { host: new GhPullRequestHost({ repo: 'o/r', execFileFn }), calls }
  }

  it('merges two pages, sends the cursor only on the second, and returns the first page header', async () => {
    const { host, calls } = hostFor([
      page([threadNode('T1', [commentNode('C1', 'alice', 'one')])], 'CUR1'),
      page([threadNode('T2', [commentNode('C2', 'bob', 'two')], { isResolved: true })], null),
    ])
    const result = await host.listReviewThreads(9, { trustedAuthors: [] })

    expect(calls).toHaveLength(2)
    expect(calls[0]?.slice(0, 3)).toEqual(['api', 'graphql', '-f'])
    expect(calls[0]?.slice(4)).toEqual(['-f', 'owner=o', '-f', 'name=r', '-F', 'number=9'])
    expect(calls[0]?.[3]).toMatch(/^query=query\(/)
    expect(calls[1]?.slice(4)).toEqual(['-f', 'owner=o', '-f', 'name=r', '-F', 'number=9', '-f', 'endCursor=CUR1'])
    expect(result.pullRequest).toEqual({
      number: 9,
      url: 'https://github.com/o/r/pull/9',
      title: 'feat: x',
      body: 'PR body',
      headRefName: 'feat/x',
      headRefOid: 'abc123',
      baseRefName: 'main',
      authorLogin: 'dev',
    })
    expect(result.threads.map((t) => [t.id, t.isResolved])).toEqual([['T1', false], ['T2', true]])
  })

  it('keeps a null line on an outdated thread, strips [bot], and flags truncated comments', async () => {
    const { host } = hostFor([
      page(
        [
          threadNode(
            'T1',
            [commentNode('C1', 'coderabbit[bot]', 'hi', 'Bot'), commentNode('C2', 'alice', 'reply')],
            { line: null, isOutdated: true, originalLine: 7 },
            150,
          ),
          threadNode('T2', [commentNode('C3', null, 'orphan')]),
        ],
        null,
      ),
    ])
    const { threads } = await host.listReviewThreads(9, { trustedAuthors: [] })

    expect(threads[0]).toMatchObject({ line: null, originalLine: 7, isOutdated: true, commentsTruncated: true })
    expect(threads[0]?.comments[0]).toMatchObject({ authorLogin: 'coderabbit', authorType: 'Bot' })
    expect(threads[0]?.comments[1]).toMatchObject({ authorLogin: 'alice', authorType: 'User' })
    expect(threads[1]).toMatchObject({ commentsTruncated: false })
    expect(threads[1]?.comments[0]).toMatchObject({ authorLogin: 'ghost', authorType: 'User' })
  })

  it('parses a marker only from a trusted root comment', async () => {
    const body = `Please fix.\n${marker}`
    const { host } = hostFor([
      page(
        [
          threadNode('trusted', [commentNode('C1', 'reviewer[bot]', body, 'Bot')]),
          threadNode('untrusted', [commentNode('C2', 'mallory', body)]),
          threadNode('reply', [commentNode('C3', 'alice', 'plain'), commentNode('C4', 'reviewer[bot]', body, 'Bot')]),
        ],
        null,
      ),
    ])
    const { threads } = await host.listReviewThreads(9, { trustedAuthors: ['reviewer[bot]'] })

    expect(threads.map((t) => [t.id, t.finding === null ? null : t.finding.finding.id, t.markerError])).toEqual([
      ['trusted', 'f-0000000001', null],
      ['untrusted', null, null],
      ['reply', null, null],
    ])
  })

  it('trusts a [bot] entry only for a Bot author', async () => {
    const { host } = hostFor([
      page(
        [
          threadNode('bot', [commentNode('C1', 'coderabbit', marker, 'Bot')]),
          threadNode('user', [commentNode('C2', 'coderabbit', marker)]),
        ],
        null,
      ),
    ])
    const { threads } = await host.listReviewThreads(9, { trustedAuthors: ['coderabbit[bot]'] })
    expect(threads.map((t) => [t.id, t.finding === null ? null : t.finding.finding.id, t.markerError])).toEqual([
      ['bot', 'f-0000000001', null],
      ['user', null, null],
    ])
  })

  it('trusts a Bot through its bare login too, in either form the host reports it', async () => {
    const { host } = hostFor([
      page(
        [
          threadNode('graphql', [commentNode('C1', 'review-bot', marker, 'Bot')]),
          threadNode('rest', [commentNode('C2', 'review-bot[bot]', marker, 'Bot')]),
          threadNode('user', [commentNode('C3', 'review-bot', marker)]),
        ],
        null,
      ),
    ])
    const { threads } = await host.listReviewThreads(9, { trustedAuthors: ['review-bot'] })
    expect(threads.map((t) => [t.id, t.finding?.finding.id ?? null])).toEqual([
      ['graphql', 'f-0000000001'],
      ['rest', 'f-0000000001'],
      ['user', 'f-0000000001'],
    ])
  })

  it('parses nothing when no author is trusted', async () => {
    const { host } = hostFor([page([threadNode('T1', [commentNode('C1', 'reviewer', marker)])], null)])
    const { threads } = await host.listReviewThreads(9, { trustedAuthors: [] })
    expect(threads[0]).toMatchObject({ finding: null, markerError: null })
  })

  it('reports a malformed marker on its own thread without failing the call', async () => {
    const { host } = hostFor([
      page(
        [
          threadNode('bad', [commentNode('C1', 'reviewer', '<!-- code-review:finding {not json} -->')]),
          threadNode('good', [commentNode('C2', 'reviewer', marker)]),
        ],
        null,
      ),
    ])
    const { threads } = await host.listReviewThreads(9, { trustedAuthors: ['reviewer'] })

    expect(threads[0]?.finding).toBeNull()
    expect(threads[0]?.markerError).toContain('invalid JSON')
    expect(threads[1]?.finding?.finding.id).toBe('f-0000000001')
    expect(threads[1]?.markerError).toBeNull()
  })
})

describe('GhPullRequestHost.replyToReviewThread', () => {
  const mutationResult = JSON.stringify({
    data: { addPullRequestReviewThreadReply: { comment: { id: 'PRRC_1', url: 'https://github.com/o/r/pull/9#discussion_r1' } } },
  })

  it('posts the body from a temp file via -F and returns the new comment id and url', async () => {
    const body = 'café\r\n  `literal` $text  \n'
    const calls: (readonly string[])[] = []
    const bodies: Buffer[] = []
    const execFileFn = vi.fn(async (_file: string, args: readonly string[]) => {
      calls.push(args)
      const bodyArg = args.find((arg) => arg.startsWith('body=@'))
      if (bodyArg !== undefined) bodies.push(await readFile(bodyArg.slice('body=@'.length)))
      return { stdout: mutationResult, stderr: '' }
    })
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })

    const result = await host.replyToReviewThread('PRRT_abc', body)

    expect(result).toEqual({ id: 'PRRC_1', url: 'https://github.com/o/r/pull/9#discussion_r1' })
    expect(calls).toHaveLength(1)
    expect(calls[0]?.slice(0, 3)).toEqual(['api', 'graphql', '-f'])
    expect(calls[0]?.[3]).toMatch(/^query=mutation\(\$id: ID!, \$body: String!\)/)
    expect(calls[0]?.[3]).toContain('addPullRequestReviewThreadReply(input: {pullRequestReviewThreadId: $id, body: $body})')
    expect(calls[0]?.[3]).not.toMatch(/resolveReviewThread|unresolveReviewThread/)
    expect(calls[0]?.slice(4)).toEqual(['-f', 'id=PRRT_abc', '-F', expect.stringMatching(/^body=@.*[/\\]body\.md$/)])
    expect(bodies).toEqual([Buffer.from(body, 'utf8')])
  })

  it('rejects an unexpected response shape', async () => {
    const execFileFn = vi.fn(async () => ({ stdout: '{"data":{}}', stderr: '' }))
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    await expect(host.replyToReviewThread('PRRT_abc', 'x')).rejects.toThrow()
  })
})

describe('GhPullRequestHost.resolveReviewThread', () => {
  const respond = (isResolved: boolean) =>
    vi.fn<(file: string, args: readonly string[]) => Promise<{ stdout: string; stderr: string }>>(async () => ({
      stdout: JSON.stringify({ data: { resolveReviewThread: { thread: { isResolved } } } }),
      stderr: '',
    }))

  it('resolves the thread by its node id', async () => {
    const execFileFn = respond(true)
    await new GhPullRequestHost({ repo: 'o/r', execFileFn }).resolveReviewThread('PRRT_abc')
    expect(execFileFn).toHaveBeenCalledTimes(1)
    const args = execFileFn.mock.calls[0]?.[1]
    expect(args?.[3]).toContain('resolveReviewThread(input: {threadId: $id})')
    expect(args?.slice(4)).toEqual(['-f', 'id=PRRT_abc'])
  })

  it('fails when GitHub leaves the thread open', async () => {
    await expect(new GhPullRequestHost({ repo: 'o/r', execFileFn: respond(false) }).resolveReviewThread('PRRT_abc')).rejects.toThrow()
  })
})

const sha = 'a'.repeat(40)
const staleSha = 'b'.repeat(40)

const stateMarker = (headSha: string, outcome = 'APPROVED'): string =>
  new JsonReviewCodec().state({
    v: 1,
    schema_revision: 1,
    sha: headSha,
    outcome,
    records: [],
  } as never)

const signalNode = (number: number, overrides: Record<string, unknown> = {}) => ({
  number,
  url: `https://github.com/o/r/pull/${number}`,
  title: `feat(42): thing ${number}`,
  state: 'OPEN',
  isDraft: false,
  headRefOid: sha,
  headRefName: `feat/42-thing-${number}`,
  baseRefName: 'main',
  mergeable: 'MERGEABLE',
  mergeStateStatus: 'CLEAN',
  labels: { nodes: [{ name: 'hold' }] },
  commits: {
    nodes: [
      {
        commit: {
          statusCheckRollup: {
            contexts: {
              pageInfo: { hasNextPage: false },
              nodes: [
                { type: 'CheckRun', name: 'build', status: 'COMPLETED', conclusion: 'SUCCESS' },
                { type: 'CheckRun', name: 'lint', status: 'IN_PROGRESS', conclusion: null },
                { type: 'StatusContext', context: 'ci/legacy', state: 'FAILURE' },
                { type: 'StatusContext', context: 'ci/wait', state: 'PENDING' },
              ],
            },
          },
        },
      },
    ],
  },
  reviewThreads: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{ isResolved: false, isOutdated: false }, { isResolved: true, isOutdated: false }] },
  reviews: { nodes: [] },
  comments: { nodes: [] },
  ...overrides,
})

const signalsHost = (list: unknown[], nodes: Record<number, unknown>, extra: unknown[] = []) => {
  const calls: [string, readonly string[]][] = []
  const execFileFn = vi.fn(async (file: string, args: readonly string[]) => {
    calls.push([file, args])
    if (args[0] === 'pr') {
      const wanted = { open: 'OPEN', merged: 'MERGED' }[args[args.indexOf('--state') + 1] ?? '']
      const rows = (list as { state: string }[]).filter((row) => wanted === undefined || row.state === wanted)
      return { stdout: JSON.stringify(rows), stderr: '' }
    }
    const next = extra.shift()
    if (next !== undefined) return { stdout: JSON.stringify(next), stderr: '' }
    const repository: Record<string, unknown> = { defaultBranchRef: { name: 'main' } }
    for (const [number, node] of Object.entries(nodes)) repository[`pr${number}`] = node
    return { stdout: JSON.stringify({ data: { repository } }), stderr: '' }
  })
  return { host: new GhPullRequestHost({ repo: 'o/r', execFileFn }), calls }
}

const listed = (number: number, state = 'OPEN', base = 'main') => ({
  number,
  headRefName: `feat/42-thing-${number}`,
  baseRefName: base,
  title: 'x',
  state,
})

const author = (login: string, type = 'User') => ({ login, type })

describe('GhPullRequestHost.pullRequestSignalsForTickets', () => {
  it('maps the GraphQL node into signals with an open and a merged pr list and one query', async () => {
    const { host, calls } = signalsHost([listed(1)], { 1: signalNode(1) })
    const result = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev' })

    expect(calls.map(([, args]) => args.slice(0, 2))).toEqual([['pr', 'list'], ['pr', 'list'], ['api', 'graphql']])
    expect(calls.slice(0, 2).map(([, args]) => args[args.indexOf('--state') + 1])).toEqual(['open', 'merged'])
    expect(result).toEqual([
      {
        ticket: '42',
        number: 1,
        url: 'https://github.com/o/r/pull/1',
        title: 'feat(42): thing 1',
        state: 'open',
        isDraft: false,
        headSha: sha,
        headRefName: 'feat/42-thing-1',
        baseRefName: 'main',
        labels: ['hold'],
        mergeable: 'MERGEABLE',
        mergeStateStatus: 'CLEAN',
        checks: [
          { name: 'build', status: 'completed', conclusion: 'success' },
          { name: 'lint', status: 'in_progress', conclusion: null },
          { name: 'ci/legacy', status: 'completed', conclusion: 'failure' },
          { name: 'ci/wait', status: 'pending', conclusion: null },
        ],
        checksTruncated: false,
        unresolvedThreads: 1,
        outdatedThreads: 0,
        reviewerVerdict: null,
        reviewerUsageLimit: null,
      },
    ])
  })

  it('returns a PR merged into the default branch and drops closed and off-default merged PRs', async () => {
    const { host } = signalsHost(
      [listed(1, 'MERGED'), listed(2, 'CLOSED'), listed(3, 'MERGED', 'release')],
      { 1: signalNode(1, { state: 'MERGED' }), 3: signalNode(3, { state: 'MERGED', baseRefName: 'release' }) },
    )
    const result = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev' })
    expect(result.map((r) => [r.number, r.state])).toEqual([[1, 'merged']])
  })

  it('makes no GraphQL call when no PR matches', async () => {
    const { host, calls } = signalsHost([listed(1)], {})
    expect(await host.pullRequestSignalsForTickets(['99'], { reviewer: 'rev' })).toEqual([])
    expect(calls).toHaveLength(2)
  })

  it('returns an open PR however many merged PRs exist', async () => {
    const merged = Array.from({ length: 300 }, (_, i) => listed(100 + i, 'MERGED'))
    const { host } = signalsHost([listed(1), ...merged], { 1: signalNode(1) })
    const result = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev' })
    expect(result.some((r) => r.number === 1 && r.state === 'open')).toBe(true)
  })

  it('flags truncated checks', async () => {
    const node = signalNode(1, {
      commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { pageInfo: { hasNextPage: true }, nodes: [] } } } }] },
    })
    const { host } = signalsHost([listed(1)], { 1: node })
    const [signals] = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev' })
    expect(signals?.checksTruncated).toBe(true)
  })

  it('counts outdated unresolved threads across further pages', async () => {
    const node = signalNode(1, {
      reviewThreads: { pageInfo: { hasNextPage: true, endCursor: 'c1' }, nodes: [{ isResolved: false, isOutdated: true }] },
    })
    const page = {
      data: {
        repository: {
          pullRequest: {
            reviewThreads: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: [{ isResolved: false, isOutdated: false }, { isResolved: true, isOutdated: true }],
            },
          },
        },
      },
    }
    const { host, calls } = signalsHost([listed(1)], { 1: node }, [undefined, page])
    const [signals] = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev' })
    expect(signals?.unresolvedThreads).toBe(2)
    expect(signals?.outdatedThreads).toBe(1)
    expect(calls.at(-1)?.[1]).toContain('endCursor=c1')
  })

  it('takes the newest verdict from the configured reviewer across reviews and comments', async () => {
    const node = signalNode(1, {
      reviews: { nodes: [{ body: stateMarker(staleSha, 'CHANGES_NEEDED'), createdAt: '2026-01-01T00:00:00Z', author: author('rev') }] },
      comments: { nodes: [{ body: stateMarker(sha), createdAt: '2026-01-02T00:00:00Z', author: author('rev') }] },
    })
    const { host } = signalsHost([listed(1)], { 1: node })
    const [signals] = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev' })
    expect(signals?.reviewerVerdict).toEqual({ sha, outcome: 'APPROVED' })
  })

  it('returns a null verdict when no reviewer is configured, whoever posted a marker', async () => {
    const node = signalNode(1, {
      comments: { nodes: [{ body: stateMarker(sha), createdAt: '2026-01-02T00:00:00Z', author: author('rev') }] },
    })
    const { host } = signalsHost([listed(1)], { 1: node })
    const [signals] = await host.pullRequestSignalsForTickets(['42'], {})
    expect(signals?.reviewerVerdict).toBeNull()
  })

  it('orders markers by last edit time, so an edited older comment wins', async () => {
    const node = signalNode(1, {
      comments: {
        nodes: [
          { body: stateMarker(staleSha, 'CHANGES_NEEDED'), createdAt: '2026-01-05T00:00:00Z', author: author('rev') },
          { body: stateMarker(sha), createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-09T00:00:00Z', author: author('rev') },
        ],
      },
    })
    const { host } = signalsHost([listed(1)], { 1: node })
    const [signals] = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev' })
    expect(signals?.reviewerVerdict).toEqual({ sha, outcome: 'APPROVED' })
  })

  it('finds the verdict when the state comment is older than 50 newer comments and asks for 100', async () => {
    const newer = Array.from({ length: 60 }, (_, i) => ({
      body: 'chatter',
      createdAt: `2026-02-01T00:00:${String(i).padStart(2, '0')}Z`,
      author: author('someone'),
    }))
    const node = signalNode(1, {
      comments: { nodes: [{ body: stateMarker(sha), createdAt: '2026-01-01T00:00:00Z', author: author('rev') }, ...newer] },
    })
    const { host, calls } = signalsHost([listed(1)], { 1: node })
    const [signals] = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev' })
    expect(signals?.reviewerVerdict).toEqual({ sha, outcome: 'APPROVED' })
    const query = calls.at(-1)?.[1].find((arg) => arg.startsWith('query=')) ?? ''
    expect(query).toContain('comments(last: 100)')
    expect(query).toContain('reviews(last: 100)')
  })

  it('follows earlier comment pages to find a marker older than the first window', async () => {
    const chatter = Array.from({ length: 100 }, (_, i) => ({
      body: 'chatter',
      createdAt: `2026-02-01T00:00:${String(i % 60).padStart(2, '0')}Z`,
      author: author('someone'),
    }))
    const node = signalNode(1, {
      comments: { pageInfo: { hasPreviousPage: true, startCursor: 's1' }, nodes: chatter },
    })
    const earlier = {
      data: {
        repository: {
          pullRequest: {
            comments: {
              pageInfo: { hasPreviousPage: false, startCursor: null },
              nodes: [{ body: stateMarker(sha), createdAt: '2026-01-01T00:00:00Z', author: author('rev') }],
            },
          },
        },
      },
    }
    const { host, calls } = signalsHost([listed(1)], { 1: node }, [undefined, earlier])
    const [signals] = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev' })
    expect(signals?.reviewerVerdict).toEqual({ sha, outcome: 'APPROVED' })
    const last = calls.at(-1)?.[1] ?? []
    expect(last).toContain('startCursor=s1')
    expect(last.find((arg) => arg.startsWith('query='))).toContain('comments(last: 100, before: $startCursor)')
  })

  it('ignores a marker from any other author, including a user sharing a bot login', async () => {
    const node = signalNode(1, {
      comments: {
        nodes: [
          { body: stateMarker(sha), createdAt: '2026-01-02T00:00:00Z', author: author('intruder') },
          { body: stateMarker(sha), createdAt: '2026-01-03T00:00:00Z', author: author('rev', 'User') },
        ],
      },
    })
    const { host } = signalsHost([listed(1)], { 1: node })
    const [signals] = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev[bot]' })
    expect(signals?.reviewerVerdict).toBeNull()
  })

  it('trusts a Bot author for a [bot] reviewer entry', async () => {
    const node = signalNode(1, {
      comments: { nodes: [{ body: stateMarker(sha), createdAt: '2026-01-03T00:00:00Z', author: author('rev', 'Bot') }] },
    })
    const { host } = signalsHost([listed(1)], { 1: node })
    const [signals] = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev[bot]' })
    expect(signals?.reviewerVerdict).toEqual({ sha, outcome: 'APPROVED' })
  })

  it('trusts a Bot author whose login already carries the [bot] suffix', async () => {
    const node = signalNode(1, {
      comments: { nodes: [{ body: stateMarker(sha), createdAt: '2026-01-03T00:00:00Z', author: author('coderabbit[bot]', 'Bot') }] },
    })
    const { host } = signalsHost([listed(1)], { 1: node })
    const [signals] = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'coderabbit[bot]' })
    expect(signals?.reviewerVerdict).toEqual({ sha, outcome: 'APPROVED' })
  })

  it('gives a null verdict when the newest trusted marker is malformed', async () => {
    const node = signalNode(1, {
      comments: {
        nodes: [
          { body: stateMarker(sha), createdAt: '2026-01-01T00:00:00Z', author: author('rev') },
          { body: '<!-- code-review:state {not json} -->', createdAt: '2026-01-02T00:00:00Z', author: author('rev') },
        ],
      },
    })
    const { host } = signalsHost([listed(1)], { 1: node })
    const [signals] = await host.pullRequestSignalsForTickets(['42'], { reviewer: 'rev' })
    expect(signals?.reviewerVerdict).toBeNull()
  })
})

describe('GhPullRequestHost.pullRequestSignals', () => {
  it('reads one PR by number without a ticket', async () => {
    const { host } = signalsHost([], { 7: signalNode(7) })
    const status = await host.pullRequestSignals(7, { reviewer: 'rev' })
    expect(status.number).toBe(7)
    expect(status).not.toHaveProperty('ticket')
  })

  it('reads one PR by number with no reviewer and a null verdict', async () => {
    const node = signalNode(7, {
      comments: { nodes: [{ body: stateMarker(sha), createdAt: '2026-01-02T00:00:00Z', author: author('rev') }] },
    })
    const { host } = signalsHost([], { 7: node })
    const status = await host.pullRequestSignals(7, { reviewer: undefined })
    expect(status.reviewerVerdict).toBeNull()
  })

  describe('reviewer usage limit', () => {
    const title = '> **Incomplete: Claude usage limit reached.** '
    const limitComment = (resets: string, quote = '> ', outcome = 'INCOMPLETE') =>
      `${title}\n${quote}\n${quote}**Resets:** ${resets}\n\n[Re-run all jobs](https://github.com/o/r/actions/runs/1)\n\n${stateMarker(sha, outcome)}`
    const read = async (body: string, reviewer: string | null = 'rev') => {
      const node = signalNode(7, { comments: { nodes: [{ body, createdAt: '2026-01-02T00:00:00Z', author: author('rev') }] } })
      const { host } = signalsHost([], { 7: node })
      return host.pullRequestSignals(7, { reviewer: reviewer ?? undefined })
    }

    it.each([
      ['a UTC time', '2026-11-30 07:00 UTC', { resetsAt: '2026-11-30T07:00:00.000Z', resetText: null }],
      ['free text', '7am (UTC)', { resetsAt: null, resetText: '7am (UTC)' }],
      ['an unknown time', 'unknown. Claude Code did not report a reset time', { resetsAt: null, resetText: null }],
    ])('reads %s from the bot\'s blockquote', async (_name, resets, expected) => {
      const status = await read(limitComment(resets))
      expect(status.reviewerVerdict).toEqual({ sha, outcome: 'INCOMPLETE' })
      expect(status.reviewerUsageLimit).toEqual(expected)
    })

    it('reads the Resets line without the blockquote prefix', async () => {
      const status = await read(limitComment('2026-11-30 07:00 UTC', ''))
      expect(status.reviewerUsageLimit).toEqual({ resetsAt: '2026-11-30T07:00:00.000Z', resetText: null })
    })

    it('reads a missing Resets line as an unknown reset', async () => {
      const status = await read(`${title}\n\n${stateMarker(sha, 'INCOMPLETE')}`)
      expect(status.reviewerUsageLimit).toEqual({ resetsAt: null, resetText: null })
    })

    it('ignores the wording unless the outcome is INCOMPLETE', async () => {
      expect((await read(limitComment('7am (UTC)', '> ', 'CHANGES_NEEDED'))).reviewerUsageLimit).toBeNull()
    })

    it('ignores wording that is quoted mid-line or sits in a comment with another title', async () => {
      const quoted = `A finding says "**Incomplete: Claude usage limit reached.**" is wrong.\n\n${stateMarker(sha, 'INCOMPLETE')}`
      expect((await read(quoted)).reviewerUsageLimit).toBeNull()
      const other = `> **Incomplete: the review ran out of time.**\n> **Resets:** 7am\n\n${stateMarker(sha, 'INCOMPLETE')}`
      expect((await read(other)).reviewerUsageLimit).toBeNull()
    })

    it('is null with no configured reviewer', async () => {
      expect((await read(limitComment('7am (UTC)'), null)).reviewerUsageLimit).toBeNull()
    })
  })

  it('throws when the PR does not exist', async () => {
    const { host } = signalsHost([], { 7: null })
    await expect(host.pullRequestSignals(7, { reviewer: 'rev' })).rejects.toThrow('pull request #7 was not found')
  })
})

describe('GhPullRequestHost.mergePullRequest', () => {
  const outcome = (pullRequest: { state: string; autoMergeRequest?: object | null; mergeQueueEntry?: object | null }) =>
    JSON.stringify({ data: { repository: { pullRequest: { autoMergeRequest: null, mergeQueueEntry: null, ...pullRequest } } } })
  const hostWith = (stdout: string, isMergeQueueEnabled = false) => {
    const calls: (readonly string[])[] = []
    const execFileFn = vi.fn(async (_file: string, args: readonly string[]) => {
      calls.push(args)
      if (args[0] !== 'api') return { stdout: '', stderr: '' }
      if (args.some((arg) => arg.includes('isMergeQueueEnabled'))) {
        return { stdout: JSON.stringify({ data: { repository: { pullRequest: { isMergeQueueEnabled } } } }), stderr: '' }
      }
      return { stdout, stderr: '' }
    })
    const merge = () => calls.find((args) => args[0] === 'pr')
    return { host: new GhPullRequestHost({ repo: 'o/r', execFileFn }), calls, merge }
  }
  const options = { method: 'squash' as const, expectedHeadOid: 'abc123', deleteBranch: true }

  it('pins the head, passes the method and delete flag, and never passes --admin', async () => {
    const { host, calls, merge } = hostWith(outcome({ state: 'MERGED' }))
    expect(await host.mergePullRequest(7, options)).toBe('merged')
    expect(merge()).toEqual(['pr', 'merge', '7', '--repo', 'o/r', '--squash', '--match-head-commit', 'abc123', '--delete-branch'])
    expect(calls.flat()).not.toContain('--admin')
  })

  it('drops --delete-branch when the base branch has a merge queue, since gh rejects the combination', async () => {
    const { host, merge } = hostWith(outcome({ state: 'OPEN', mergeQueueEntry: { id: 'q' } }), true)
    expect(await host.mergePullRequest(7, options)).toBe('queued')
    expect(merge()).toEqual(['pr', 'merge', '7', '--repo', 'o/r', '--squash', '--match-head-commit', 'abc123'])
  })

  it('omits --delete-branch when the policy does not ask for it', async () => {
    const { host, calls } = hostWith(outcome({ state: 'MERGED' }))
    await host.mergePullRequest(7, { ...options, method: 'rebase', deleteBranch: false })
    expect(calls[0]).toEqual(['pr', 'merge', '7', '--repo', 'o/r', '--rebase', '--match-head-commit', 'abc123'])
    expect(calls).toHaveLength(2)
  })

  it('reports queued and auto-merge-enabled from the pull request after the call', async () => {
    expect(await hostWith(outcome({ state: 'OPEN', mergeQueueEntry: { id: 'q' } })).host.mergePullRequest(7, options)).toBe('queued')
    expect(await hostWith(outcome({ state: 'OPEN', autoMergeRequest: { enabledAt: 'now' } })).host.mergePullRequest(7, options)).toBe('auto-merge-enabled')
  })

  it('throws when the pull request is neither merged, queued nor set to auto-merge', async () => {
    await expect(hostWith(outcome({ state: 'OPEN' })).host.mergePullRequest(7, options)).rejects.toThrow(/not merged, queued/)
  })

  it('passes a body for a squash or merge, and leaves a rebase without one', async () => {
    const body = '* one\n\nCo-authored-by: Jo <jo@example.com>'
    const squash = hostWith(outcome({ state: 'MERGED' }))
    await squash.host.mergePullRequest(7, { ...options, body })
    expect(squash.merge()).toEqual(['pr', 'merge', '7', '--repo', 'o/r', '--squash', '--match-head-commit', 'abc123', '--delete-branch', '--body', body])

    const rebase = hostWith(outcome({ state: 'MERGED' }))
    await rebase.host.mergePullRequest(7, { ...options, method: 'rebase', body })
    expect(rebase.merge()).not.toContain('--body')

    const merge = hostWith(outcome({ state: 'MERGED' }))
    await merge.host.mergePullRequest(7, { ...options, method: 'merge', body })
    expect(merge.merge()).toContain('--merge')
    expect(merge.merge()).not.toContain('--squash')
    expect(merge.merge()).toEqual(expect.arrayContaining(['--body', body]))
  })

  it('propagates a failed merge call without reading the outcome', async () => {
    const execFileFn = vi.fn(async () => {
      throw new Error('head moved')
    })
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    await expect(host.mergePullRequest(7, { ...options, deleteBranch: false })).rejects.toThrow('head moved')
    expect(execFileFn).toHaveBeenCalledTimes(1)
  })
})

describe('GhPullRequestHost.rerunReview', () => {
  const checksResponse = (nodes: object[], hasNextPage = false) =>
    JSON.stringify({
      data: {
        repository: {
          pullRequest: {
            headRefOid: sha,
            commits: { nodes: [{ commit: { statusCheckRollup: { contexts: { pageInfo: { hasNextPage }, nodes } } } }] },
          },
        },
      },
    })
  const run = (id: number, job = 9) => `https://github.com/o/r/actions/runs/${id}/job/${job}`
  const checkRun = (name: string, detailsUrl: string | null) => ({ type: 'CheckRun', name, detailsUrl })
  const hostWith = (nodes: object[], hasNextPage = false, attempt = 1) => {
    const calls: (readonly string[])[] = []
    const execFileFn = vi.fn(async (_file: string, args: readonly string[]) => {
      calls.push(args)
      if (args[0] === 'api') return { stdout: checksResponse(nodes, hasNextPage), stderr: '' }
      return { stdout: args[1] === 'view' ? JSON.stringify({ attempt }) : '', stderr: '' }
    })
    return { host: new GhPullRequestHost({ repo: 'o/r', execFileFn }), calls }
  }

  it('re-runs the run behind the reviewer check and reports it', async () => {
    const { host, calls } = hostWith([checkRun('build', run(1)), checkRun('review', run(5)), { type: 'StatusContext' }])
    expect(await host.rerunReview(7, { reviewer: 'rev' })).toEqual({ number: 7, headSha: sha, runId: 5, checkName: 'review', attempt: 2 })
    expect(calls.at(-1)).toEqual(['run', 'rerun', '5', '--repo', 'o/r'])
  })

  it('matches the reviewer by login and treats jobs of one run as one run', async () => {
    const { host, calls } = hostWith([checkRun('Gatekeeper / verdict', run(5, 1)), checkRun('gatekeeper / post', run(5, 2))])
    expect((await host.rerunReview(7, { reviewer: 'gatekeeper[bot]' })).runId).toBe(5)
    expect(calls.at(-1)).toEqual(['run', 'rerun', '5', '--repo', 'o/r'])
  })

  it('reports the attempt the re-run started as one past the attempt read before it', async () => {
    const { host, calls } = hostWith([checkRun('review', run(5))], false, 3)
    expect((await host.rerunReview(7, { reviewer: 'rev' })).attempt).toBe(4)
    expect(calls.slice(-2)).toEqual([
      ['run', 'view', '5', '--repo', 'o/r', '--json', 'attempt'],
      ['run', 'rerun', '5', '--repo', 'o/r'],
    ])
  })

  it('re-runs the newest run when every run carries the same reviewer check names', async () => {
    const { host, calls } = hostWith([
      checkRun('Gatekeeper / verdict', run(5, 1)),
      checkRun('gatekeeper / post', run(5, 2)),
      checkRun('Gatekeeper / verdict', run(9, 1)),
      checkRun('gatekeeper / post', run(9, 2)),
    ])
    expect((await host.rerunReview(7, { reviewer: 'gatekeeper[bot]' })).runId).toBe(9)
    expect(calls.at(-1)).toEqual(['run', 'rerun', '9', '--repo', 'o/r'])
  })

  it('fails with a named error when there is no reviewer check', async () => {
    const { host, calls } = hostWith([checkRun('build', run(1))])
    await expect(host.rerunReview(7, { reviewer: 'rev' })).rejects.toMatchObject({ name: 'ReviewerRunNotFoundError' })
    expect(calls.every((args) => args[0] === 'api')).toBe(true)
  })

  it('fails with a named error when the reviewer check has no Actions run', async () => {
    const { host } = hostWith([checkRun('review', 'https://example.test/checks/1'), checkRun('review 2', null)])
    await expect(host.rerunReview(7, { reviewer: 'rev' })).rejects.toThrow(/no GitHub Actions run/)
  })

  it('fails with a named error when reviewer checks belong to several runs', async () => {
    const { host, calls } = hostWith([checkRun('review a', run(5)), checkRun('review b', run(6))])
    await expect(host.rerunReview(7, { reviewer: 'rev' })).rejects.toMatchObject({ name: 'ReviewerRunAmbiguousError' })
    expect(calls.every((args) => args[0] === 'api')).toBe(true)
  })

  it('re-runs the highest run when one check name appears in several runs', async () => {
    const { host, calls } = hostWith([checkRun('review', run(5)), checkRun('review', run(9)), checkRun('review', run(7))])
    expect((await host.rerunReview(7, { reviewer: 'rev' })).runId).toBe(9)
    expect(calls.at(-1)).toEqual(['run', 'rerun', '9', '--repo', 'o/r'])
  })

  it('does not take a preview check for the reviewer', async () => {
    const { host, calls } = hostWith([checkRun('review', run(5)), checkRun('preview', run(6))])
    expect((await host.rerunReview(7, { reviewer: 'gatekeeper' })).runId).toBe(5)
    expect(calls.at(-1)).toEqual(['run', 'rerun', '5', '--repo', 'o/r'])
  })

  it('says when the checks were truncated', async () => {
    const { host } = hostWith([], true)
    await expect(host.rerunReview(7, { reviewer: 'rev' })).rejects.toThrow(/more checks than were read/)
  })

  it('propagates a failed re-run', async () => {
    const execFileFn = vi.fn(async (_file: string, args: readonly string[]) => {
      if (args[0] === 'run' && args[1] === 'rerun') throw new Error('run is still in progress')
      if (args[0] === 'run') return { stdout: '{"attempt":1}', stderr: '' }
      return { stdout: checksResponse([checkRun('review', run(5))]), stderr: '' }
    })
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    await expect(host.rerunReview(7, { reviewer: 'rev' })).rejects.toThrow('still in progress')
  })
})

describe('GhPullRequestHost default gh runner', () => {
  const installFakeGh = async (script: string): Promise<{ directory: string; env: NodeJS.ProcessEnv }> => {
    const directory = await mkdtemp(join(tmpdir(), 'fr-gh-'))
    const fakeGh = join(directory, 'gh')
    await writeFile(fakeGh, script)
    await chmod(fakeGh, 0o755)
    return { directory, env: { PATH: `${directory}:${process.env['PATH'] ?? ''}`, GH_TOKEN: 'owner-token' } }
  }

  it('sets GH_TOKEN on the child from the token callback, leaving the base env and the command line alone', async () => {
    const { directory, env } = await installFakeGh('#!/bin/sh\nprintf "%s|%s" "$GH_TOKEN" "$*"\n')
    try {
      const githubToken = vi.fn(async () => 'ghs_install')
      const host = new GhPullRequestHost({ repo: 'o/r', env, githubToken })

      const branch = await host.defaultBranch()

      expect(branch.startsWith('ghs_install|')).toBe(true)
      expect(branch).not.toContain('|ghs_install')
      expect(env['GH_TOKEN']).toBe('owner-token')
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('gives the owner upload the injected owner token and never the installation token', async () => {
    const { directory, env } = await installFakeGh(
      '#!/bin/sh\nprintf "%s|%s|%s\\n" "$GH_TOKEN" "$GITHUB_TOKEN" "$*" >> "$LOG_FILE"\nenv >> "$LOG_FILE.$2.env"\nif [ "$2" = "create" ]; then echo https://github.com/o/r/pull/42; fi\n',
    )
    try {
      const logFile = join(directory, 'log.txt')
      const githubToken = vi.fn(async () => 'ghs_installation')
      const host = new GhPullRequestHost({ repo: 'o/r', env: { ...env, LOG_FILE: logFile, GH_TOKEN: 'owner_pat' }, githubToken })

      await host.createPullRequest(template, { attach: ['./a.png#A'] })

      const lines = (await readFile(logFile, 'utf8')).trim().split('\n')
      expect(lines).toHaveLength(2)
      const [create = '', upload = ''] = lines
      expect(create.startsWith('ghs_installation|')).toBe(true)
      expect(create).toContain('pr create')
      expect(upload).toContain('pr edit 42 --repo o/r --body-file')
      expect(upload).toContain('--attach ./a.png#A')
      expect(upload.startsWith('owner_pat|')).toBe(true)
      expect(upload).not.toContain('ghs_installation')
      expect(await readFile(`${logFile}.edit.env`, 'utf8')).not.toContain('ghs_installation')
      expect(await readFile(`${logFile}.create.env`, 'utf8')).toContain('GH_TOKEN=ghs_installation')
      expect(githubToken).toHaveBeenCalledTimes(1)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('keeps the owner env when the token callback yields nothing or is absent', async () => {
    const { directory, env } = await installFakeGh('#!/bin/sh\nprintf "%s" "$GH_TOKEN"\n')
    try {
      await expect(new GhPullRequestHost({ repo: 'o/r', env }).defaultBranch()).resolves.toBe('owner-token')
      await expect(
        new GhPullRequestHost({ repo: 'o/r', env, githubToken: async () => undefined }).defaultBranch(),
      ).resolves.toBe('owner-token')
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('evicts the token and retries once after a 401 from gh', async () => {
    const { directory, env } = await installFakeGh(
      `#!/bin/sh\nif [ "$GH_TOKEN" = "stale" ]; then echo "gh: Bad credentials (HTTP 401)" >&2; exit 1; fi\nprintf "%s" "$GH_TOKEN"\n`,
    )
    try {
      const tokens = ['stale', 'fresh']
      const githubToken = vi.fn(async () => tokens.shift())
      const evictGithubToken = vi.fn()
      const host = new GhPullRequestHost({ repo: 'o/r', env, githubToken, evictGithubToken })

      await expect(host.defaultBranch()).resolves.toBe('fresh')
      expect(evictGithubToken).toHaveBeenCalledTimes(1)
      expect(githubToken).toHaveBeenCalledTimes(2)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('evicts and retries a gh api 401 even when stdout holds a JSON error body', async () => {
    const reply = '{"data":{"addPullRequestReviewThreadReply":{"comment":{"id":"c1","url":"https://github.com/o/r/pull/9#c1"}}}}'
    const { directory, env } = await installFakeGh(
      `#!/bin/sh\necho x >> "$(dirname "$0")/runs"\nif [ "$GH_TOKEN" = "stale" ]; then echo '{"message":"Bad credentials"}'; echo "gh: Bad credentials (HTTP 401)" >&2; exit 1; fi\nprintf '%s' '${reply}'\n`,
    )
    try {
      const tokens = ['stale', 'fresh']
      const githubToken = vi.fn(async () => tokens.shift())
      const evictGithubToken = vi.fn()
      const host = new GhPullRequestHost({ repo: 'o/r', env, githubToken, evictGithubToken })

      await expect(host.replyToReviewThread('t1', 'thanks')).resolves.toEqual({
        id: 'c1',
        url: 'https://github.com/o/r/pull/9#c1',
      })
      expect(evictGithubToken).toHaveBeenCalledTimes(1)
      expect((await readFile(join(directory, 'runs'), 'utf8')).trim().split('\n')).toHaveLength(2)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('throws without evicting or retrying when a non-api gh run printed a PR URL before a 401', async () => {
    const { directory, env } = await installFakeGh(
      `#!/bin/sh\necho x >> "$(dirname "$0")/runs"\necho "https://github.com/o/r/pull/9"\necho "gh: Bad credentials (HTTP 401)" >&2\nexit 1\n`,
    )
    try {
      const evictGithubToken = vi.fn()
      const host = new GhPullRequestHost({ repo: 'o/r', env, githubToken: async () => 'ghs_install', evictGithubToken })

      await expect(host.commentOnPullRequest(9, 'see attached', { attach: ['shot.png'] })).rejects.toThrow()

      expect((await readFile(join(directory, 'runs'), 'utf8')).trim().split('\n')).toHaveLength(1)
      expect(evictGithubToken).not.toHaveBeenCalled()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('does not evict or retry a 401 when gh already printed a PR URL', async () => {
    const { directory, env } = await installFakeGh(
      `#!/bin/sh\necho x >> "$(dirname "$0")/runs"\necho "https://github.com/o/r/pull/9"\necho "HTTP 401" >&2\nexit 1\n`,
    )
    try {
      const evictGithubToken = vi.fn()
      const host = new GhPullRequestHost({ repo: 'o/r', env, githubToken: async () => 'ghs_install', evictGithubToken })

      const created = await host.createPullRequest(template)

      expect(created.url).toBe('https://github.com/o/r/pull/9')
      expect((await readFile(join(directory, 'runs'), 'utf8')).trim().split('\n')).toHaveLength(1)
      expect(evictGithubToken).not.toHaveBeenCalled()
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})

describe('GhPullRequestHost.updateBranch', () => {
  it('delegates to the branch updater', async () => {
    const execFileFn = vi.fn(async () => ({ stdout: '{"message":"Updating pull request branch."}', stderr: '' }))
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    expect(await host.updateBranch(7, 'abc123')).toEqual({ status: 'accepted', message: 'Updating pull request branch.' })
    expect(execFileFn).toHaveBeenCalledWith('gh', ['api', '--method', 'PUT', 'repos/o/r/pulls/7/update-branch', '-f', 'expected_head_sha=abc123'])
  })
})

describe('GhPullRequestHost.commits', () => {
  it('reads every page of commits and splits each message into headline and body', async () => {
    const pages = [
      [{ commit: { message: 'feat: a\n\nDetail line\n\nCo-authored-by: Other <other@example.com>' } }],
      [{ commit: { message: 'fix: b' } }, { commit: { message: 'chore: c\n\nCo-authored-by: Third <third@example.com>' } }],
    ]
    const execFileFn = vi.fn(async () => ({ stdout: JSON.stringify(pages), stderr: '' }))
    const host = new GhPullRequestHost({ repo: 'o/r', execFileFn })
    expect(await host.commits(7)).toEqual([
      { headline: 'feat: a', body: 'Detail line\n\nCo-authored-by: Other <other@example.com>' },
      { headline: 'fix: b', body: '' },
      { headline: 'chore: c', body: 'Co-authored-by: Third <third@example.com>' },
    ])
    expect(execFileFn).toHaveBeenCalledTimes(1)
    expect(execFileFn).toHaveBeenCalledWith('gh', ['api', '--paginate', '--slurp', 'repos/o/r/pulls/7/commits?per_page=100'])
  })
})
