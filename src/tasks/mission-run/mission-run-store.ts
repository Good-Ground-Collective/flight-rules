import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { FlightRulesHome } from '../../shared/flight-rules-home/flight-rules-home.js'
import { MissionRunError } from './mission-run-error.js'
import { LegacyMissionRunSchema, MissionRunSchema, type LegacyMissionRun, type MissionRun, type MissionRunKey } from './mission-run.schema.js'

const MissionRunStorePropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  home: z.string().default(() => homedir()),
  flightRulesHome: z.instanceof(FlightRulesHome).optional(),
  trackerIdentity: z
    .custom<(repositoryRoot: string) => string | undefined>((value) => typeof value === 'function')
    .default(() => () => undefined),
})
export type MissionRunStoreProps = z.input<typeof MissionRunStorePropsSchema>

/**
 * Keeps one JSON file per started mission under
 * `<flight-rules home>/missions/runs/` (default `~/.flight-rules/missions/runs/`),
 * keyed by the tracker identity, the scope and the id, so a mission is the same
 * one from whichever directory it is read. Another person has another state
 * folder, and a file whose recorded key differs from the one asked for is ignored.
 *
 * A run stored under the earlier key, the checkout it started in, is found
 * through the checkout the caller is in when there is one, otherwise by
 * scanning both runs folders (this one and the old
 * `$XDG_STATE_HOME/flight-rules/missions/runs/`) for the scope and id. A single
 * match is rewritten under the new key and its old file removed; matches from
 * several checkouts fail with a `MissionRunError` naming them, since merging
 * them could lose a go-ahead. Only a run whose checkout reads the same tracker
 * as the key is a match, the checkout's tracker being resolved from its own
 * config like a mission's launch directory; one whose checkout reads another
 * tracker is left where it is. A checkout whose tracker cannot be resolved (it
 * was deleted, or has no usable config) still matches, so the run of a deleted
 * checkout stays recoverable.
 */
export class MissionRunStore {
  private readonly env: Record<string, string | undefined>
  private readonly home: string
  private readonly flightRulesHome: FlightRulesHome
  private readonly trackerIdentity: (repositoryRoot: string) => string | undefined

  constructor(props: MissionRunStoreProps = {}) {
    const parsed = MissionRunStorePropsSchema.parse(props)
    this.env = parsed.env
    this.home = parsed.home
    this.flightRulesHome = parsed.flightRulesHome ?? new FlightRulesHome({ env: props.env, home: props.home })
    this.trackerIdentity = parsed.trackerIdentity
  }

  folder(): string {
    return this.flightRulesHome.path('missions', 'runs')
  }

  /** `legacyRoot` is the main checkout the caller is in, where a run stored under the earlier key is looked for first. */
  read(key: MissionRunKey, legacyRoot?: string): MissionRun | undefined {
    const run = this.readFile(this.pathFor(key))
    if (run !== undefined && run.trackerIdentity === key.trackerIdentity && run.scope === key.scope && run.id === key.id) return run
    return this.adoptLegacy(key, legacyRoot)
  }

  /** Like `read`, but a run that cannot be told apart from another, such as two legacy runs for one scope, reads as absent. */
  readIfUnambiguous(key: MissionRunKey, legacyRoot?: string): MissionRun | undefined {
    try {
      return this.read(key, legacyRoot)
    } catch (error) {
      if (error instanceof MissionRunError) return undefined
      throw error
    }
  }

  write(run: MissionRun): void {
    const valid = MissionRunSchema.parse(run)
    const folder = this.folder()
    mkdirSync(folder, { recursive: true, mode: 0o700 })

    const temp = join(folder, `.${randomBytes(6).toString('hex')}.tmp`)
    try {
      writeFileSync(temp, JSON.stringify(valid, null, 2) + '\n', { mode: 0o600 })
      renameSync(temp, this.pathFor(valid))
    } catch (error) {
      rmSync(temp, { force: true })
      throw error
    }
  }

  /** Removes the run, and the one stored under the earlier key for `legacyRoot`. */
  remove(key: MissionRunKey, legacyRoot?: string): void {
    rmSync(this.pathFor(key), { force: true })
    if (legacyRoot === undefined) return
    for (const folder of this.folders()) rmSync(join(folder, this.legacyFileName(legacyRoot, key)), { force: true })
  }

  private folders(): string[] {
    return [this.folder(), this.legacyFolder()]
  }

  private legacyFolder(): string {
    const stateHome = this.env['XDG_STATE_HOME']
    const base = stateHome !== undefined && stateHome !== '' ? stateHome : join(this.home, '.local', 'state')
    return join(base, 'flight-rules', 'missions', 'runs')
  }

  private adoptLegacy(key: MissionRunKey, legacyRoot: string | undefined): MissionRun | undefined {
    const matches = this.legacyMatches(key, legacyRoot)
    const roots = [...new Set(matches.map((match) => match.run.repositoryRoot))]
    if (roots.length > 1) {
      throw new MissionRunError(
        `${key.scope} ${key.id} has a stored go-ahead in more than one checkout (${roots.join(', ')}); stop it in the ones that are not wanted with \`flight-rules mission stop ${key.scope} ${key.id}\` run from that checkout`,
      )
    }
    const match = matches[0]
    if (match === undefined) return undefined

    const { scope, id, goAhead, settled } = match.run
    const adopted: MissionRun = { v: 2, trackerIdentity: key.trackerIdentity, scope, id, goAhead, settled }
    this.write(adopted)
    for (const file of matches.map((entry) => entry.file)) rmSync(file, { force: true })
    return adopted
  }

  private legacyMatches(key: MissionRunKey, legacyRoot: string | undefined): { file: string; run: LegacyMissionRun }[] {
    const hinted = legacyRoot === undefined ? [] : this.folders().map((folder) => join(folder, this.legacyFileName(legacyRoot, key)))
    const hintedMatches = this.matching(hinted, key)
    if (hintedMatches.length > 0) return hintedMatches
    return this.matching(this.folders().flatMap((folder) => this.filesIn(folder)), key)
  }

  private matching(files: string[], key: MissionRunKey): { file: string; run: LegacyMissionRun }[] {
    return files.flatMap((file) => {
      const run = this.readLegacyFile(file)
      return run !== undefined && run.scope === key.scope && run.id === key.id && this.sameTracker(run.repositoryRoot, key) ? [{ file, run }] : []
    })
  }

  private sameTracker(repositoryRoot: string, key: MissionRunKey): boolean {
    const identity = this.trackerIdentity(repositoryRoot)
    return identity === undefined || identity === key.trackerIdentity
  }

  private filesIn(folder: string): string[] {
    try {
      return readdirSync(folder)
        .filter((name) => name.endsWith('.json'))
        .map((name) => join(folder, name))
    } catch {
      return []
    }
  }

  private readFile(file: string): MissionRun | undefined {
    try {
      const parsed = MissionRunSchema.safeParse(JSON.parse(readFileSync(file, 'utf-8')))
      return parsed.success ? parsed.data : undefined
    } catch {
      return undefined
    }
  }

  private readLegacyFile(file: string): LegacyMissionRun | undefined {
    try {
      const parsed = LegacyMissionRunSchema.safeParse(JSON.parse(readFileSync(file, 'utf-8')))
      return parsed.success ? parsed.data : undefined
    } catch {
      return undefined
    }
  }

  private pathFor(key: MissionRunKey): string {
    return join(this.folder(), this.fileName([key.trackerIdentity, key.scope, key.id]))
  }

  private legacyFileName(repositoryRoot: string, key: MissionRunKey): string {
    return this.fileName([repositoryRoot, key.scope, key.id])
  }

  private fileName(parts: string[]): string {
    const digest = createHash('sha256').update(JSON.stringify(parts)).digest('hex')
    return `${digest.slice(0, 32)}.json`
  }
}
