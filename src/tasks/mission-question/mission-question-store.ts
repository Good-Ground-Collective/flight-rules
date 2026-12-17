import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { FlightRulesHome } from '../../shared/flight-rules-home/flight-rules-home.js'
import { MissionQuestionError } from './mission-question-error.js'
import { MissionQuestionFileSchema, missionQuestionLimit, type MissionQuestion, type MissionQuestionKey } from './mission-question.schema.js'

const MissionQuestionStorePropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  home: z.string().default(() => homedir()),
  flightRulesHome: z.instanceof(FlightRulesHome).optional(),
})
export type MissionQuestionStoreProps = z.input<typeof MissionQuestionStorePropsSchema>

/**
 * Keeps the questions a mission has asked a person and not yet closed, one JSON
 * file per mission under `<flight-rules home>/missions/questions/`, keyed by the
 * tracker identity, the scope and the id like the mission's run. It is separate
 * from the run: a question can be asked before the run exists, and starting or
 * stopping a mission leaves it alone, so the next run on the same scope finds
 * the open question instead of asking it again.
 *
 * A missing file is an empty list. A file that cannot be read or does not hold
 * this mission's questions is a `MissionQuestionError` naming it, never an empty
 * list, because an empty list would make the agent ask the question twice.
 */
export class MissionQuestionStore {
  private readonly flightRulesHome: FlightRulesHome

  constructor(props: MissionQuestionStoreProps = {}) {
    const parsed = MissionQuestionStorePropsSchema.parse(props)
    this.flightRulesHome = parsed.flightRulesHome ?? new FlightRulesHome({ env: props.env, home: props.home })
  }

  folder(): string {
    return this.flightRulesHome.path('missions', 'questions')
  }

  /** The open questions, oldest first. */
  list(key: MissionQuestionKey): MissionQuestion[] {
    return this.read(key)
  }

  /** Records a question. Adding a `questionId` that is already recorded replaces that entry, so the list never holds an id twice. */
  add(key: MissionQuestionKey, question: MissionQuestion): MissionQuestion[] {
    const questions = [...this.read(key).filter((existing) => existing.questionId !== question.questionId), question]
    if (questions.length > missionQuestionLimit) {
      throw new MissionQuestionError(`a mission keeps at most ${missionQuestionLimit} open questions; close the ones that are answered or dropped`)
    }
    this.write(key, questions)
    return questions
  }

  /** Removes a question that was answered or dropped; an id that is not recorded is an error. */
  close(key: MissionQuestionKey, questionId: string): MissionQuestion {
    const questions = this.read(key)
    const closed = questions.find((existing) => existing.questionId === questionId)
    if (closed === undefined) throw new MissionQuestionError(`no open question ${questionId} is recorded for ${key.scope} ${key.id}`)

    const remaining = questions.filter((existing) => existing.questionId !== questionId)
    if (remaining.length === 0) rmSync(this.pathFor(key), { force: true })
    else this.write(key, remaining)
    return closed
  }

  private read(key: MissionQuestionKey): MissionQuestion[] {
    const file = this.pathFor(key)
    let text: string
    try {
      text = readFileSync(file, 'utf-8')
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
      throw new MissionQuestionError(`cannot read the open questions in ${file}: ${error instanceof Error ? error.message : String(error)}`)
    }

    try {
      const stored = MissionQuestionFileSchema.parse(JSON.parse(text))
      if (stored.trackerIdentity !== key.trackerIdentity || stored.scope !== key.scope || stored.id !== key.id) {
        throw new Error(`it records the questions of ${stored.scope} ${stored.id} on ${stored.trackerIdentity}`)
      }
      return stored.questions
    } catch (error) {
      throw new MissionQuestionError(`the open questions in ${file} are unreadable (${error instanceof Error ? error.message : String(error)}); fix or delete the file`)
    }
  }

  private write(key: MissionQuestionKey, questions: MissionQuestion[]): void {
    const valid = MissionQuestionFileSchema.parse({ v: 1, ...key, questions })
    const folder = this.folder()
    mkdirSync(folder, { recursive: true, mode: 0o700 })

    const temp = join(folder, `.${randomBytes(6).toString('hex')}.tmp`)
    try {
      writeFileSync(temp, JSON.stringify(valid, null, 2) + '\n', { mode: 0o600 })
      renameSync(temp, this.pathFor(key))
    } catch (error) {
      rmSync(temp, { force: true })
      throw error
    }
  }

  private pathFor(key: MissionQuestionKey): string {
    const digest = createHash('sha256').update(JSON.stringify([key.trackerIdentity, key.scope, key.id])).digest('hex')
    return join(this.folder(), `${digest.slice(0, 32)}.json`)
  }
}
