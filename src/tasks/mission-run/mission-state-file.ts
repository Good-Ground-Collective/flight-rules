import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The two recipes a mission's state files share: the file name is the first 32
 * hex digits of a sha256 over the JSON of the key parts, and a file is written
 * by a temporary file in the same folder renamed into place, the folder 0700
 * and the file 0600. Stored runs and stored questions both use it, so a change
 * to either recipe is made once.
 */
export class MissionStateFile {
  /** The file name for the key parts, `<digest>.json`. */
  fileName(parts: string[]): string {
    const digest = createHash('sha256').update(JSON.stringify(parts)).digest('hex')
    return `${digest.slice(0, 32)}.json`
  }

  /** Writes `value` as JSON to `file` in `folder` through a temporary file, so a reader never sees half a file. */
  write(folder: string, file: string, value: unknown): void {
    mkdirSync(folder, { recursive: true, mode: 0o700 })

    const temp = join(folder, `.${randomBytes(6).toString('hex')}.tmp`)
    try {
      writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 })
      renameSync(temp, file)
    } catch (error) {
      rmSync(temp, { force: true })
      throw error
    }
  }
}
