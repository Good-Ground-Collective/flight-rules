import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { FlightRulesHome } from '../../../shared/flight-rules-home/flight-rules-home.js'
import { MissionQuestionStore } from '../mission-question-store.js'
import { MissionQuestionError } from '../mission-question-error.js'
import { missionQuestionLimit, type MissionQuestion } from '../mission-question.schema.js'

const directories: string[] = []
afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

const storeInFolder = (): { store: MissionQuestionStore; root: string } => {
  const root = mkdtempSync(join(tmpdir(), 'flight-rules-mission-question-'))
  directories.push(root)
  return { store: new MissionQuestionStore({ flightRulesHome: new FlightRulesHome({ env: { FLIGHT_RULES_HOME: root } }) }), root }
}

const key = { trackerIdentity: 'github:acme/widgets', scope: 'epic', id: '352' } as const

const question = (overrides: Partial<MissionQuestion> = {}): MissionQuestion => ({
  questionId: 'q-1',
  route: 'tools',
  ticket: '353',
  asks: 'Which option for the cache?',
  sessionId: 'session-1',
  askedAt: '2026-12-07T10:00:00Z',
  ...overrides,
})

const onlyFile = (store: MissionQuestionStore): string => {
  const [name] = readdirSync(store.folder())
  return join(store.folder(), name ?? '')
}

describe('MissionQuestionStore', () => {
  it('lists nothing when no file exists', () => {
    expect(storeInFolder().store.list(key)).toEqual([])
  })

  it('lists a recorded question', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    expect(store.list(key)).toEqual([question()])
  })

  it('keeps the questions oldest first', () => {
    const { store } = storeInFolder()
    store.add(key, question({ questionId: 'a' }))
    store.add(key, question({ questionId: 'b' }))
    expect(store.list(key).map((entry) => entry.questionId)).toEqual(['a', 'b'])
  })

  it('replaces the entry of an id that is added again', () => {
    const { store } = storeInFolder()
    store.add(key, question({ asks: 'first' }))
    store.add(key, question({ asks: 'second' }))
    expect(store.list(key)).toEqual([question({ asks: 'second' })])
  })

  it('keeps the questions of one mission apart from another', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    expect(store.list({ ...key, id: '353' })).toEqual([])
  })

  it('keeps the questions of one tracker apart from another', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    expect(store.list({ ...key, trackerIdentity: 'github:acme/other' })).toEqual([])
  })

  it('returns the question it closes', () => {
    const { store } = storeInFolder()
    store.add(key, question({ questionId: 'a' }))
    expect(store.close(key, 'a').questionId).toBe('a')
  })

  it('keeps the other questions when one is closed', () => {
    const { store } = storeInFolder()
    store.add(key, question({ questionId: 'a' }))
    store.add(key, question({ questionId: 'b' }))
    store.close(key, 'a')
    expect(store.list(key).map((entry) => entry.questionId)).toEqual(['b'])
  })

  it('leaves an empty list when the last question is closed', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    store.close(key, 'q-1')
    expect(store.list(key)).toEqual([])
  })

  it('refuses a stored file whose askedAt is not a date', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    const file = onlyFile(store)
    writeFileSync(file, readFileSync(file, 'utf-8').replace('2026-12-07T10:00:00Z', 'yesterday'))
    expect(() => store.list(key)).toThrow(MissionQuestionError)
  })

  it('refuses to close an id that is not recorded', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    expect(() => store.close(key, 'other')).toThrow(MissionQuestionError)
  })

  it('refuses to close on a mission with no file', () => {
    expect(() => storeInFolder().store.close(key, 'q-1')).toThrow(/no open question q-1 is recorded for epic 352/)
  })

  it('refuses a question over the limit', () => {
    const { store } = storeInFolder()
    for (let index = 0; index < missionQuestionLimit; index += 1) store.add(key, question({ questionId: `q-${index}` }))
    expect(() => store.add(key, question({ questionId: 'one-too-many' }))).toThrow(/at most 200 open questions/)
  })

  it('keeps the stored questions when one is refused for the limit', () => {
    const { store } = storeInFolder()
    for (let index = 0; index < missionQuestionLimit; index += 1) store.add(key, question({ questionId: `q-${index}` }))
    expect(() => store.add(key, question({ questionId: 'one-too-many' }))).toThrow()
    expect(store.list(key)).toHaveLength(missionQuestionLimit)
  })

  it('names the file when it is not JSON', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    const file = onlyFile(store)
    writeFileSync(file, '{not json')
    expect(() => store.list(key)).toThrow(file)
  })

  it('fails on a file that does not match the schema instead of listing nothing', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    writeFileSync(onlyFile(store), JSON.stringify({ v: 1 }))
    expect(() => store.list(key)).toThrow(MissionQuestionError)
  })

  it('fails on a file recorded for another mission', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    const file = onlyFile(store)
    const stored = JSON.parse(readFileSync(file, 'utf-8')) as Record<string, unknown>
    writeFileSync(file, JSON.stringify({ ...stored, id: '999' }))
    expect(() => store.list(key)).toThrow(/records the questions of epic 999/)
  })

  it('refuses to add to a file that cannot be parsed', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    writeFileSync(onlyFile(store), 'nope')
    expect(() => store.add(key, question({ questionId: 'b' }))).toThrow(MissionQuestionError)
  })

  it('writes the file with mode 0600', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    expect(statSync(onlyFile(store)).mode & 0o777).toBe(0o600)
  })

  it('creates the folder with mode 0700', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    expect(statSync(store.folder()).mode & 0o777).toBe(0o700)
  })

  it('leaves no temporary file behind', () => {
    const { store } = storeInFolder()
    store.add(key, question())
    expect(readdirSync(store.folder()).filter((name) => name.endsWith('.tmp'))).toEqual([])
  })

  it('keeps its files under missions/questions in the flight-rules home', () => {
    const { store, root } = storeInFolder()
    expect(store.folder()).toBe(join(root, 'missions', 'questions'))
  })

  it('does not create the folder just to list', () => {
    const { store } = storeInFolder()
    store.list(key)
    expect(existsSync(store.folder())).toBe(false)
  })
})
