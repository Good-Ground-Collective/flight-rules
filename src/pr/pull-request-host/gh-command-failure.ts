import { z } from 'zod'

const GhCommandFailurePropsSchema = z.object({
  error: z.unknown(),
})

export type GhCommandFailureProps = z.input<typeof GhCommandFailurePropsSchema>

/** What a failed `gh` call left behind: its status, the stdout and stderr the child process printed, and a one-line description. */
export class GhCommandFailure {
  private readonly error: unknown

  constructor(props: GhCommandFailureProps) {
    this.error = GhCommandFailurePropsSchema.parse(props).error
  }

  get stdout(): string | undefined {
    return this.readString('stdout')
  }

  get stderr(): string | undefined {
    return this.readString('stderr')
  }

  /** The exit status, or the system's error code when the command did not run. */
  get status(): number | string | undefined {
    if (typeof this.error !== 'object' || this.error === null || !('code' in this.error)) return undefined
    const { code } = this.error
    return typeof code === 'number' || typeof code === 'string' ? code : undefined
  }

  /** The first non-empty line of stderr, or of the error's own message when stderr is missing or blank. */
  describe(): string {
    const stderr = this.stderr?.trim()
    const text = stderr !== undefined && stderr.length > 0 ? stderr : this.error instanceof Error ? this.error.message : String(this.error)
    return text.split('\n')[0]?.trim() ?? text
  }

  private readString(key: 'stdout' | 'stderr'): string | undefined {
    if (typeof this.error !== 'object' || this.error === null) return undefined
    if (key === 'stdout' && 'stdout' in this.error) return typeof this.error.stdout === 'string' ? this.error.stdout : undefined
    if (key === 'stderr' && 'stderr' in this.error) return typeof this.error.stderr === 'string' ? this.error.stderr : undefined
    return undefined
  }
}
