import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { FlightRulesHome } from '../../shared/flight-rules-home/flight-rules-home.js'
import { MissionRunSchema, type MissionRun, type MissionRunKey } from './mission-run.schema.js'

const MissionRunStorePropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  home: z.string().default(() => homedir()),
  flightRulesHome: z.instanceof(FlightRulesHome).optional(),
})
export type MissionRunStoreProps = z.input<typeof MissionRunStorePropsSchema>

/**
 * Keeps one JSON file per started mission under
 * `<flight-rules home>/missions/runs/` (default `~/.flight-rules/missions/runs/`),
 * keyed by the main checkout's
 * git top level, the scope and the id. Another person has another state folder,
 * and another checkout has another top level, so a lookup never returns their
 * run. A file whose recorded key differs from the one asked for is ignored.
 * A run that exists only under the old `$XDG_STATE_HOME/flight-rules/missions/runs/`
 * is still read, and moves to the new folder when it is next written.
 */
export class MissionRunStore {
  private readonly env: Record<string, string | undefined>
  private readonly home: string
  private readonly flightRulesHome: FlightRulesHome

  constructor(props: MissionRunStoreProps = {}) {
    const parsed = MissionRunStorePropsSchema.parse(props)
    this.env = parsed.env
    this.home = parsed.home
    this.flightRulesHome = parsed.flightRulesHome ?? new FlightRulesHome({ env: props.env, home: props.home })
  }

  folder(): string {
    return this.flightRulesHome.path('missions', 'runs')
  }

  read(key: MissionRunKey): MissionRun | undefined {
    const run = this.readFile(this.pathFor(key)) ?? this.readFile(this.legacyPathFor(key))
    return run !== undefined && run.repositoryRoot === key.repositoryRoot && run.scope === key.scope && run.id === key.id ? run : undefined
  }

  write(run: MissionRun): void {
    const valid = MissionRunSchema.parse(run)
    const folder = this.folder()
    mkdirSync(folder, { recursive: true, mode: 0o700 })

    const temp = join(folder, `.${randomBytes(6).toString('hex')}.tmp`)
    try {
      writeFileSync(temp, JSON.stringify(valid, null, 2) + '\n', { mode: 0o600 })
      renameSync(temp, this.pathFor(valid))
      rmSync(this.legacyPathFor(valid), { force: true })
    } catch (error) {
      rmSync(temp, { force: true })
      throw error
    }
  }

  remove(key: MissionRunKey): void {
    rmSync(this.pathFor(key), { force: true })
    rmSync(this.legacyPathFor(key), { force: true })
  }

  private legacyFolder(): string {
    const stateHome = this.env['XDG_STATE_HOME']
    const base = stateHome !== undefined && stateHome !== '' ? stateHome : join(this.home, '.local', 'state')
    return join(base, 'flight-rules', 'missions', 'runs')
  }

  private readFile(file: string): MissionRun | undefined {
    try {
      const parsed = MissionRunSchema.safeParse(JSON.parse(readFileSync(file, 'utf-8')))
      return parsed.success ? parsed.data : undefined
    } catch {
      return undefined
    }
  }

  private pathFor(key: MissionRunKey): string {
    return join(this.folder(), this.fileName(key))
  }

  private legacyPathFor(key: MissionRunKey): string {
    return join(this.legacyFolder(), this.fileName(key))
  }

  private fileName(key: MissionRunKey): string {
    const digest = createHash('sha256').update(JSON.stringify([key.repositoryRoot, key.scope, key.id])).digest('hex')
    return `${digest.slice(0, 32)}.json`
  }
}
