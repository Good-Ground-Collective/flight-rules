import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { MissionRunStore } from '../mission-run-store.js'
import { MissionRunError } from '../mission-run-error.js'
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

const state = (): { xdg: string; home: string } => ({ xdg: temporary(), home: temporary() })

const storeIn = ({ xdg, home }: { xdg: string; home: string }, trackerIdentity: (repositoryRoot: string) => string | undefined = () => undefined): MissionRunStore =>
  new MissionRunStore({ env: { XDG_STATE_HOME: xdg, FLIGHT_RULES_HOME: home }, trackerIdentity })

const store = (): MissionRunStore => storeIn(state())

const tracker = 'github:acme/widgets'
const key = { trackerIdentity: tracker, scope: 'epic', id: '352' } as const

const run = (overrides: Partial<MissionRun> = {}): MissionRun => ({
  v: 2,
  trackerIdentity: tracker,
  scope: 'epic',
  id: '352',
  goAhead: { givenAt: '2026-12-07T10:00:00Z', trustedLogins: ['reviewer'], baseBranch: 'main', bases: { 'acme/widgets': 'develop' }, subset: null },
  settled: [],
  ...overrides,
})

const legacyRun = (repositoryRoot: string, overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  v: 1,
  repositoryRoot,
  scope: 'epic',
  id: '352',
  goAhead: { givenAt: '2026-12-07T10:00:00Z', trustedLogins: ['reviewer'], baseBranch: 'release', subset: ['353'] },
  settled: [{ ticket: '353', action: 'start', headSha: null, reason: 'gave up', settledAt: '2026-12-07T11:00:00Z' }],
  ...overrides,
})

const legacyDigest = (repositoryRoot: string, scope = 'epic', id = '352'): string =>
  `${createHash('sha256').update(JSON.stringify([repositoryRoot, scope, id])).digest('hex').slice(0, 32)}.json`

const writeLegacy = (runs: MissionRunStore, repositoryRoot: string, folder: string = runs.folder(), overrides: Record<string, unknown> = {}): string => {
  mkdirSync(folder, { recursive: true })
  const file = join(folder, legacyDigest(repositoryRoot))
  writeFileSync(file, JSON.stringify(legacyRun(repositoryRoot, overrides)))
  return file
}

describe('MissionRunStore holds', () => {
  it.each([undefined, null, { at: '2026-12-07T12:00:00Z', by: 'octocat' }, { at: '2026-12-07T12:00:00Z', by: null }])('round-trips a run held as %j', (held) => {
    const runs = store()
    const stored = run(held === undefined ? {} : { held })

    runs.write(stored)

    expect(runs.read(key)).toEqual(stored)
  })
})

describe('MissionRunStore', () => {
  it('keeps one private file per tracker and scope under the flight-rules home', () => {
    const runs = store()
    runs.write(run())
    runs.write(run({ id: '400' }))
    runs.write(run({ trackerIdentity: 'github:acme/other' }))

    expect(runs.folder()).toMatch(/missions\/runs$/)
    expect(statSync(runs.folder()).mode & 0o777).toBe(0o700)
    const files = readdirSync(runs.folder())
    expect(files).toHaveLength(3)
    expect(statSync(join(runs.folder(), files[0] ?? '')).mode & 0o777).toBe(0o600)
    expect(runs.read(key)).toEqual(run())
  })

  it("never returns another tracker's or another scope's run", () => {
    const runs = store()
    runs.write(run())

    expect(runs.read({ ...key, trackerIdentity: 'github:acme/other' })).toBeUndefined()
    expect(runs.read({ ...key, trackerIdentity: 'jira:acme.atlassian.net' })).toBeUndefined()
    expect(runs.read({ ...key, scope: 'initiative' })).toBeUndefined()
    expect(runs.read({ ...key, id: '353' })).toBeUndefined()
  })

  it('ignores a file whose recorded key differs from the one asked for, or that is malformed', () => {
    const runs = store()
    runs.write(run())
    const file = join(runs.folder(), readdirSync(runs.folder())[0] ?? '')
    const stored = JSON.parse(readFileSync(file, 'utf-8')) as MissionRun

    writeFileSync(file, JSON.stringify({ ...stored, trackerIdentity: 'github:someone/else' }))
    expect(runs.read(key)).toBeUndefined()

    writeFileSync(file, '{ not json')
    expect(runs.read(key)).toBeUndefined()
  })

  it('removes only the run asked for, and tolerates a missing one', () => {
    const runs = store()
    runs.write(run())
    runs.write(run({ id: '400' }))

    runs.remove(key)
    runs.remove(key)

    expect(runs.read(key)).toBeUndefined()
    expect(runs.read({ ...key, id: '400' })).toBeDefined()
  })

  it('rejects an invalid run without writing it', () => {
    const runs = store()
    expect(() => runs.write(run({ id: 'a b' }))).toThrow()
    expect(() => readdirSync(runs.folder())).toThrow()
  })

  describe('a run stored under the earlier checkout key', () => {
    it.each([
      ['in the runs folder, through the checkout hint', false, '/work/repo'],
      ['in the runs folder, by scanning', false, undefined],
      ['in the old XDG state folder, by scanning', true, undefined],
    ])('is read %s without changing a file', (_where, inXdg, legacyRoot) => {
      const places = state()
      const runs = storeIn(places)
      const file = writeLegacy(runs, '/work/repo', inXdg ? join(places.xdg, 'flight-rules', 'missions', 'runs') : runs.folder())
      const before = readFileSync(file)

      const found = runs.read(key, legacyRoot)

      expect(found).toMatchObject({ v: 2, trackerIdentity: tracker, goAhead: { baseBranch: 'release', bases: {} } })
      expect(runs.readIfUnambiguous(key, legacyRoot)).toEqual(found)
      expect(readFileSync(file)).toEqual(before)
      const files = [places.home, places.xdg].flatMap((root) => readdirSync(root, { recursive: true, encoding: 'utf-8' })).filter((name) => name.endsWith('.json'))
      expect(files).toHaveLength(1)
      expect(runs.adopt(key, legacyRoot)).toEqual(found)
      expect(existsSync(file)).toBe(false)
    })

    it('is found and adopted through the checkout the caller is in, and its file removed', () => {
      const runs = store()
      const file = writeLegacy(runs, '/work/repo')

      const adopted = runs.adopt(key, '/work/repo')

      expect(adopted).toEqual({
        v: 2,
        trackerIdentity: tracker,
        scope: 'epic',
        id: '352',
        goAhead: { givenAt: '2026-12-07T10:00:00Z', trustedLogins: ['reviewer'], baseBranch: 'release', bases: {}, subset: ['353'] },
        settled: [{ ticket: '353', action: 'start', headSha: null, reason: 'gave up', settledAt: '2026-12-07T11:00:00Z' }],
      })
      expect(existsSync(file)).toBe(false)
      expect(runs.read(key)).toEqual(adopted)
    })

    it('is found by scanning when the caller is outside any checkout, or in another one', () => {
      const first = store()
      writeLegacy(first, '/work/repo')
      expect(first.adopt(key)?.v).toBe(2)

      const second = store()
      writeLegacy(second, '/work/repo')
      expect(second.adopt(key, '/work/elsewhere')?.goAhead.baseBranch).toBe('release')
    })

    it('is found in the old XDG state folder and removed from it', () => {
      const places = state()
      const runs = storeIn(places)
      const file = writeLegacy(runs, '/work/repo', join(places.xdg, 'flight-rules', 'missions', 'runs'))

      expect(runs.adopt(key)?.goAhead.baseBranch).toBe('release')
      expect(existsSync(file)).toBe(false)
    })

    it('is left alone when its checkout reads another tracker, and adopted when it reads the key tracker', () => {
      const places = state()
      const identities: Record<string, string | undefined> = { '/work/other': 'github:acme/gadgets', '/work/same': tracker }
      const runs = storeIn(places, (root) => identities[root])
      const foreign = writeLegacy(runs, '/work/other')

      expect(runs.adopt(key)).toBeUndefined()
      expect(runs.adopt(key, '/work/other')).toBeUndefined()
      expect(existsSync(foreign)).toBe(true)
      expect(readdirSync(runs.folder())).toEqual([foreign.split('/').pop()])

      const own = writeLegacy(runs, '/work/same')
      const adopted = runs.adopt(key)

      expect(adopted).toMatchObject({ v: 2, trackerIdentity: tracker, scope: 'epic', id: '352' })
      expect(existsSync(own)).toBe(false)
      expect(existsSync(foreign)).toBe(true)
    })

    it('adopts the run of a checkout whose tracker cannot be resolved', () => {
      const runs = storeIn(state(), () => undefined)
      const file = writeLegacy(runs, '/work/deleted')

      expect(runs.adopt(key)).toMatchObject({ v: 2, trackerIdentity: tracker })
      expect(existsSync(file)).toBe(false)
    })

    it('fails for several checkouts of one tracker, not for one of another', () => {
      const identities: Record<string, string> = { '/work/a': tracker, '/work/b': tracker, '/work/c': 'github:acme/gadgets' }
      const runs = storeIn(state(), (root) => identities[root])
      writeLegacy(runs, '/work/a')
      writeLegacy(runs, '/work/b')
      writeLegacy(runs, '/work/c')

      expect(() => runs.read(key)).toThrow(MissionRunError)
      expect(() => runs.read(key)).not.toThrow(/\/work\/c/)
    })

    it('fails naming every checkout when several hold the scope and no hint picks one', () => {
      const runs = store()
      const files = [writeLegacy(runs, '/work/repo-a'), writeLegacy(runs, '/work/repo-b')]

      expect(() => runs.read(key)).toThrow(/\/work\/repo-a.*\/work\/repo-b|\/work\/repo-b.*\/work\/repo-a/)
      expect(() => runs.read(key)).toThrow(MissionRunError)
      expect(() => runs.adopt(key)).toThrow(MissionRunError)
      expect(runs.readIfUnambiguous(key)).toBeUndefined()
      expect(runs.adoptIfUnambiguous(key)).toBeUndefined()
      expect(files.every((file) => existsSync(file))).toBe(true)
      expect(readdirSync(runs.folder())).toHaveLength(2)
    })

    it('takes the hinted checkout when several hold the scope', () => {
      const runs = store()
      const other = writeLegacy(runs, '/work/repo-a')
      const wanted = writeLegacy(runs, '/work/repo-b', runs.folder(), { goAhead: { givenAt: 'now', trustedLogins: [], baseBranch: 'develop', subset: null } })

      expect(runs.adopt(key, '/work/repo-b')?.goAhead.baseBranch).toBe('develop')
      expect(existsSync(wanted)).toBe(false)
      expect(existsSync(other)).toBe(true)
    })

    it('ignores another scope or id, and a v2 run already under the new key wins', () => {
      const runs = store()
      writeLegacy(runs, '/work/repo', runs.folder(), { id: '999' })
      expect(runs.read(key)).toBeUndefined()

      const file = writeLegacy(runs, '/work/repo')
      runs.write(run())
      expect(runs.read(key, '/work/repo')?.goAhead.baseBranch).toBe('main')
      expect(runs.adopt(key, '/work/repo')?.goAhead.baseBranch).toBe('main')
      expect(existsSync(file)).toBe(true)
    })

    it('is removed with the run through the checkout hint', () => {
      const runs = store()
      const file = writeLegacy(runs, '/work/repo')

      runs.remove(key, '/work/repo')

      expect(existsSync(file)).toBe(false)
      expect(runs.read(key)).toBeUndefined()
    })
  })
})
