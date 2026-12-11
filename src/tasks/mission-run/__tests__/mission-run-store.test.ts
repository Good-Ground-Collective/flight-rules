import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MissionRunStore } from '../mission-run-store.js'
import type { MissionRun } from '../mission-run.schema.js'

const directories: string[] = []
afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

const temporary = (): string => {
  const directory = mkdtempSync(join(tmpdir(), 'flight-rules-mission-run-'))
  directories.push(directory)
  return directory
}

const store = (): MissionRunStore => new MissionRunStore({ env: { XDG_STATE_HOME: temporary(), FLIGHT_RULES_HOME: temporary() } })

const key = { repositoryRoot: '/work/repo', scope: 'epic', id: '352' } as const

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
  it('keeps one private file per checkout and scope under the flight-rules home', () => {
    const runs = store()
    runs.write(run())
    runs.write(run({ id: '400' }))
    runs.write(run({ repositoryRoot: '/work/repo-wt-other' }))

    expect(runs.folder()).toMatch(/missions\/runs$/)
    expect(statSync(runs.folder()).mode & 0o777).toBe(0o700)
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

  it('rejects an invalid run without writing it', () => {
    const runs = store()
    expect(() => runs.write(run({ id: 'a b' }))).toThrow()
    expect(() => readdirSync(runs.folder())).toThrow()
  })

  describe('old XDG state location', () => {
    const legacy = (): { runs: MissionRunStore; legacyFile: string } => {
      const xdg = temporary()
      const home = temporary()
      const runs = new MissionRunStore({ env: { XDG_STATE_HOME: xdg, FLIGHT_RULES_HOME: home } })
      runs.write(run())
      const legacyFolder = join(xdg, 'flight-rules', 'missions', 'runs')
      mkdirSync(legacyFolder, { recursive: true })
      const name = readdirSync(runs.folder())[0] ?? ''
      const legacyFile = join(legacyFolder, name)
      renameSync(join(runs.folder(), name), legacyFile)
      return { runs, legacyFile }
    }

    it('reads a run that exists only there', () => {
      const { runs } = legacy()
      expect(readdirSync(runs.folder())).toEqual([])
      expect(runs.read(key)).toEqual(run())
    })

    it('moves it to the new location when it is next written', () => {
      const { runs, legacyFile } = legacy()
      runs.write(run({ settled: [] }))
      expect(existsSync(legacyFile)).toBe(false)
      expect(readdirSync(runs.folder())).toHaveLength(1)
      expect(runs.read(key)).toEqual(run())
    })

    it('is cleared along with the new location on remove', () => {
      const { runs, legacyFile } = legacy()
      runs.write(run())
      writeFileSync(legacyFile, JSON.stringify(run()))
      runs.remove(key)
      expect(existsSync(legacyFile)).toBe(false)
      expect(runs.read(key)).toBeUndefined()
      expect(readdirSync(runs.folder())).toEqual([])
    })
  })
})
