import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** Lends a body to gh as a temporary markdown file, so large bodies never pass through argv. */
export class TempBodyFile {
  /** Writes `body` to a temporary file, hands its path to `run`, and removes the file whether `run` resolves or throws. */
  async with<T>(body: string, run: (bodyFile: string) => Promise<T>): Promise<T> {
    const dir = await mkdtemp(join(tmpdir(), 'flight-rules-'))
    const bodyFile = join(dir, 'body.md')
    try {
      await writeFile(bodyFile, body, 'utf8')
      return await run(bodyFile)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }
}
