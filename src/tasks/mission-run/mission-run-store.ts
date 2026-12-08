import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { MissionRunSchema, type MissionRun, type MissionRunKey } from './mission-run.schema.js'

const MissionRunStorePropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).default(() => process.env),
  home: z.string().default(() => homedir()),
})
export type MissionRunStoreProps = z.input<typeof MissionRunStorePropsSchema>

/**
 * Keeps one JSON file per started mission under
 * `$XDG_STATE_HOME/flight-rules/missions/runs/` (default
 * `~/.local/state/flight-rules/missions/runs/`), keyed by the checkout's git
 * top level, the scope and the id. Another person has another state folder,
 * and another checkout has another top level, so a lookup never returns their
 * run. A file whose recorded key differs from the one asked for is ignored.
 */
export class MissionRunStore {
  private readonly env: Record<string, string | undefined>
  private readonly home: string

  constructor(props: MissionRunStoreProps = {}) {
    const parsed = MissionRunStorePropsSchema.parse(props)
    this.env = parsed.env
    this.home = parsed.home
  }

  folder(): string {
    const stateHome = this.env['XDG_STATE_HOME']
    const base = stateHome !== undefined && stateHome !== '' ? stateHome : join(this.home, '.local', 'state')
    return join(base, 'flight-rules', 'missions', 'runs')
  }

  read(key: MissionRunKey): MissionRun | undefined {
    const run = this.readFile(this.pathFor(key))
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
    } catch (error) {
      rmSync(temp, { force: true })
      throw error
    }
  }

  remove(key: MissionRunKey): void {
    rmSync(this.pathFor(key), { force: true })
  }

  /** Removes every run stored for one checkout and returns the keys it removed; a malformed file is left alone. */
  removeCheckout(repositoryRoot: string): MissionRunKey[] {
    let files: string[]
    try {
      files = readdirSync(this.folder()).filter((file) => file.endsWith('.json'))
    } catch {
      return []
    }
    const removed: MissionRunKey[] = []
    for (const file of files) {
      const path = join(this.folder(), file)
      const run = this.readFile(path)
      if (run === undefined || run.repositoryRoot !== repositoryRoot) continue
      rmSync(path, { force: true })
      removed.push({ repositoryRoot: run.repositoryRoot, scope: run.scope, id: run.id })
    }
    return removed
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
    const digest = createHash('sha256').update(JSON.stringify([key.repositoryRoot, key.scope, key.id])).digest('hex')
    return join(this.folder(), `${digest.slice(0, 32)}.json`)
  }
}
