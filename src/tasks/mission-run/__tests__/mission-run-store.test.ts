import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MissionRunStore } from '../mission-run-store.js'
import type { MissionRun } from '../mission-run.schema.js'

const directories: string[] = []
afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

const store = (): MissionRunStore => {
  const state = mkdtempSync(join(tmpdir(), 'flight-rules-mission-run-'))
  directories.push(state)
  return new MissionRunStore({ env: { XDG_STATE_HOME: state } })
}

const run = (overrides: Partial<MissionRun> = {}): MissionRun => ({
  v: 1,
  repositoryRoot: '/work/repo',
  scope: 'epic',
  id: '352',
  goAhead: { givenAt: '2026-12-07T10:00:00Z', trustedLogins: ['reviewer'], baseBranch: 'main', subset: null },
  settled: [],
  ...overrides,
})

describe('MissionRunStore', () => {
  it('keeps one private file per checkout and scope under the state folder', () => {
    const runs = store()
    runs.write(run())
    runs.write(run({ id: '400' }))
    runs.write(run({ repositoryRoot: '/work/repo-wt-other' }))

    expect(runs.folder()).toMatch(/flight-rules\/missions\/runs$/)
    const files = readdirSync(runs.folder())
    expect(files).toHaveLength(3)
    expect(statSync(join(runs.folder(), files[0] ?? '')).mode & 0o777).toBe(0o600)
    expect(runs.read({ repositoryRoot: '/work/repo', scope: 'epic', id: '352' })).toEqual(run())
  })

  it("never returns another checkout's or another scope's run", () => {
    const runs = store()
    runs.write(run())

    expect(runs.read({ repositoryRoot: '/work/repo-wt-other', scope: 'epic', id: '352' })).toBeUndefined()
    expect(runs.read({ repositoryRoot: '/work/repo', scope: 'initiative', id: '352' })).toBeUndefined()
    expect(runs.read({ repositoryRoot: '/work/repo', scope: 'epic', id: '353' })).toBeUndefined()
  })

  it('ignores a file whose recorded key differs from the one asked for, or that is malformed', () => {
    const runs = store()
    runs.write(run())
    const file = join(runs.folder(), readdirSync(runs.folder())[0] ?? '')
    const stored = JSON.parse(readFileSync(file, 'utf-8')) as MissionRun

    writeFileSync(file, JSON.stringify({ ...stored, repositoryRoot: '/someone/else' }))
    expect(runs.read({ repositoryRoot: '/work/repo', scope: 'epic', id: '352' })).toBeUndefined()

    writeFileSync(file, '{ not json')
    expect(runs.read({ repositoryRoot: '/work/repo', scope: 'epic', id: '352' })).toBeUndefined()
  })

  it('removes only the run asked for, and tolerates a missing one', () => {
    const runs = store()
    runs.write(run())
    runs.write(run({ id: '400' }))

    runs.remove({ repositoryRoot: '/work/repo', scope: 'epic', id: '352' })
    runs.remove({ repositoryRoot: '/work/repo', scope: 'epic', id: '352' })

    expect(runs.read({ repositoryRoot: '/work/repo', scope: 'epic', id: '352' })).toBeUndefined()
    expect(runs.read({ repositoryRoot: '/work/repo', scope: 'epic', id: '400' })).toBeDefined()
  })

  it("removes every run of one checkout and leaves other checkouts' runs and malformed files", () => {
    const runs = store()
    runs.write(run())
    runs.write(run({ scope: 'initiative', id: '11' }))
    runs.write(run({ repositoryRoot: '/work/repo-wt-other' }))
    writeFileSync(join(runs.folder(), 'broken.json'), '{ not json')

    const removed = runs.removeCheckout('/work/repo')

    expect(removed.map((key) => `${key.scope}:${key.id}`).sort()).toEqual(['epic:352', 'initiative:11'])
    expect(runs.read({ repositoryRoot: '/work/repo', scope: 'epic', id: '352' })).toBeUndefined()
    expect(runs.read({ repositoryRoot: '/work/repo-wt-other', scope: 'epic', id: '352' })).toBeDefined()
    expect(readdirSync(runs.folder())).toContain('broken.json')
    expect(store().removeCheckout('/work/repo')).toEqual([])
  })

  it('rejects an invalid run without writing it', () => {
    const runs = store()
    expect(() => runs.write(run({ id: 'a b' }))).toThrow()
    expect(() => readdirSync(runs.folder())).toThrow()
  })
})
