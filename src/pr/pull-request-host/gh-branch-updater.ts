import { z } from 'zod'
import { RepositorySlugSchema } from '../../git/repository/repository-slug.schema.js'
import type { ExecFileFn } from './exec-file.js'
import type { UpdateBranchResult } from './pull-request-host.js'
import { UpdateBranchResponseSchema } from './update-branch-response.schema.js'

const GhBranchUpdaterPropsSchema = z.object({
  repo: RepositorySlugSchema,
  execFile: z.custom<ExecFileFn>((value): value is ExecFileFn => typeof value === 'function'),
})

export type GhBranchUpdaterProps = z.input<typeof GhBranchUpdaterPropsSchema>

/**
 * Asks GitHub to merge the base branch into a pull request's branch, pinned to the head the caller read. A 422 (the
 * head moved, or the merge conflicts) is reported as a rejection; any other failure is thrown.
 */
export class GhBranchUpdater {
  private readonly repo: string
  private readonly execFile: ExecFileFn

  constructor(props: GhBranchUpdaterProps) {
    const parsed = GhBranchUpdaterPropsSchema.parse(props)
    this.repo = parsed.repo
    this.execFile = parsed.execFile
  }

  async update(number: number, expectedHeadSha: string): Promise<UpdateBranchResult> {
    try {
      const { stdout } = await this.execFile('gh', [
        'api',
        '--method',
        'PUT',
        `repos/${this.repo}/pulls/${number}/update-branch`,
        '-f',
        `expected_head_sha=${expectedHeadSha}`,
      ])
      return { status: 'accepted', message: this.readMessage(stdout) ?? 'Updating pull request branch.' }
    } catch (err) {
      if (!/HTTP 422/.test(this.readStringProperty(err, 'stderr') ?? '')) throw err
      const message = this.readMessage(this.readStringProperty(err, 'stdout') ?? '') ?? this.describeFailure(err)
      return { status: 'rejected', message }
    }
  }

  private readMessage(stdout: string): string | undefined {
    return UpdateBranchResponseSchema.safeParse(stdout).data
  }

  private describeFailure(err: unknown): string {
    const stderr = this.readStringProperty(err, 'stderr')?.trim()
    const text = stderr !== undefined && stderr.length > 0 ? stderr : err instanceof Error ? err.message : String(err)
    return text.split('\n')[0]?.trim() ?? text
  }

  private readStringProperty(err: unknown, key: 'stdout' | 'stderr'): string | undefined {
    if (typeof err !== 'object' || err === null) return undefined
    if (key === 'stdout' && 'stdout' in err) return typeof err.stdout === 'string' ? err.stdout : undefined
    if (key === 'stderr' && 'stderr' in err) return typeof err.stderr === 'string' ? err.stderr : undefined
    return undefined
  }
}
