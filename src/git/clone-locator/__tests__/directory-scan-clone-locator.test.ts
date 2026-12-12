import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DirectoryScanCloneLocator } from '../directory-scan-clone-locator.js'

describe('DirectoryScanCloneLocator', () => {
  let home: string

  const clone = (relative: string, url: string): string => {
    const path = join(home, relative)
    mkdirSync(join(path, '.git'), { recursive: true })
    writeFileSync(join(path, '.git', 'config'), `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n[branch "main"]\n\turl = https://example.com/other/thing.git\n`)
    return path
  }

  beforeEach(() => {
    home = realpathSync(mkdtempSync(join(tmpdir(), 'fr-clones-')))
  })

  afterEach(() => {
    rmSync(home, { recursive: true, force: true })
  })

  it('finds a clone under the default Developer root, matching case-insensitively', async () => {
    const path = clone('Developer/work/widget', 'git@github.com:Acme/Widget.git')
    const result = await new DirectoryScanCloneLocator({ home }).locate('acme/WIDGET')
    expect(result).toEqual({ repository: 'acme/WIDGET', status: 'found', paths: [path] })
  })

  it('matches HTTPS, SSH and SSH host-alias remotes of the same repository as ambiguous', async () => {
    const a = clone('Developer/a', 'https://github.com/acme/widget.git')
    const b = clone('Developer/b', 'ssh://git@github.com/acme/widget')
    const c = clone('Developer/c', 'github-work:acme/widget.git')
    const result = await new DirectoryScanCloneLocator({ home }).locate('acme/widget')
    expect(result.status).toBe('ambiguous')
    expect(result.paths).toEqual([a, b, c])
  })

  it('reports missing, and treats a fork under another owner as a different repository', async () => {
    clone('Developer/widget', 'git@github.com:forker/widget.git')
    const locator = new DirectoryScanCloneLocator({ home })
    expect(await locator.locate('acme/widget')).toEqual({ repository: 'acme/widget', status: 'missing', paths: [] })
    expect((await locator.locate('forker/widget')).status).toBe('found')
  })

  it('ignores a url that is not under the origin remote', async () => {
    const path = join(home, 'Developer', 'odd')
    mkdirSync(join(path, '.git'), { recursive: true })
    writeFileSync(join(path, '.git', 'config'), '[remote "upstream"]\n\turl = git@github.com:acme/widget.git\n')
    expect((await new DirectoryScanCloneLocator({ home }).locate('acme/widget')).status).toBe('missing')
  })

  it('finds a clone four directories below a root and not five', async () => {
    const near = clone('Developer/a/b/c/d', 'git@github.com:acme/near.git')
    clone('Developer/a/b/c/d/e', 'git@github.com:acme/far.git')
    clone('Developer/p/q/r/s/t', 'git@github.com:acme/deep.git')
    const locator = new DirectoryScanCloneLocator({ home })
    expect(await locator.locate('acme/near')).toMatchObject({ status: 'found', paths: [near] })
    expect((await locator.locate('acme/far')).status).toBe('missing')
    expect((await locator.locate('acme/deep')).status).toBe('missing')
  })

  it('never matches worktrees, dependency folders, dot-directories, backups, or symlinks', async () => {
    const worktree = join(home, 'Developer', 'wt')
    mkdirSync(worktree, { recursive: true })
    writeFileSync(join(worktree, '.git'), 'gitdir: /elsewhere/.git/worktrees/wt\n')
    clone('Developer/app/node_modules/dep', 'git@github.com:acme/dep.git')
    clone('Developer/.hidden/repo', 'git@github.com:acme/hidden.git')
    clone('Developer/.cleanup-backups/repo', 'git@github.com:acme/backup.git')
    const real = clone('elsewhere/real', 'git@github.com:acme/linked.git')
    symlinkSync(dirname(real), join(home, 'Developer', 'link'))
    clone('Developer/outer', 'git@github.com:acme/outer.git')
    clone('Developer/outer/inner', 'git@github.com:acme/inner.git')

    const locator = new DirectoryScanCloneLocator({ home })
    for (const repository of ['acme/dep', 'acme/hidden', 'acme/backup', 'acme/linked', 'acme/inner']) {
      expect((await locator.locate(repository)).status).toBe('missing')
    }
    expect((await locator.locate('acme/outer')).status).toBe('found')
  })

  it('resolves tilde and relative roots against home', async () => {
    const path = clone('code/widget', 'git@github.com:acme/widget.git')
    const other = clone('more/gadget', 'git@github.com:acme/gadget.git')
    const locator = new DirectoryScanCloneLocator({ home, roots: ['~/code', 'more'] })
    expect((await locator.locate('acme/widget')).paths).toEqual([path])
    expect((await locator.locate('acme/gadget')).paths).toEqual([other])
  })

  it('lets an explicit entry win over the scan when it is a clone of that repository', async () => {
    clone('Developer/a', 'git@github.com:acme/widget.git')
    clone('Developer/b', 'git@github.com:acme/widget.git')
    const chosen = clone('Developer/chosen', 'git@github.com:acme/widget.git')
    const locator = new DirectoryScanCloneLocator({ home, repositories: { 'acme/widget': '~/Developer/chosen' } })
    expect(await locator.locate('acme/widget')).toEqual({ repository: 'acme/widget', status: 'found', paths: [chosen] })
  })

  it('reports an explicit entry that is not a clone of that repository instead of trusting it', async () => {
    const wrong = clone('Developer/wrong', 'git@github.com:acme/other.git')
    clone('Developer/right', 'git@github.com:acme/widget.git')
    const missingPath = join(home, 'nowhere')
    const locator = new DirectoryScanCloneLocator({
      home,
      repositories: { 'acme/widget': wrong, 'acme/gadget': missingPath },
    })
    expect(await locator.locate('acme/widget')).toMatchObject({
      status: 'ambiguous',
      paths: [wrong],
      reason: expect.stringContaining('acme/other'),
    })
    expect(await locator.locate('acme/gadget')).toMatchObject({ status: 'ambiguous', paths: [missingPath] })
  })

  it('scans each root once per instance', async () => {
    const locator = new DirectoryScanCloneLocator({ home })
    expect((await locator.locate('acme/late')).status).toBe('missing')
    clone('Developer/late', 'git@github.com:acme/late.git')
    expect((await locator.locate('acme/late')).status).toBe('missing')
    expect((await new DirectoryScanCloneLocator({ home }).locate('acme/late')).status).toBe('found')
  })

  it('rejects a repository that is not owner/repo', async () => {
    await expect(new DirectoryScanCloneLocator({ home }).locate('widget')).rejects.toThrow()
  })
})
