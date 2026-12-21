import { z } from 'zod'
import { RepositorySlugSchema } from '../../git/repository/repository-slug.schema.js'
import { GhCommandFailure } from './gh-command-failure.js'
import type { ExecFileFn } from './exec-file.js'
import type { UnsentAttachment } from './pull-request-host.js'
import { TempBodyFile } from './temp-body-file.js'

const GhOwnerAttachmentUploaderPropsSchema = z.object({
  repo: RepositorySlugSchema,
  execFile: z.custom<ExecFileFn>((value): value is ExecFileFn => typeof value === 'function'),
})

export type GhOwnerAttachmentUploaderProps = z.input<typeof GhOwnerAttachmentUploaderPropsSchema>

/**
 * Gives an already-opened pull request its attachments with the owner's gh login, because GitHub's upload endpoint
 * rejects installation tokens: the app opens the pull request and only the evidence is sent by the owner.
 */
export class GhOwnerAttachmentUploader {
  private readonly repo: string
  private readonly execFile: ExecFileFn
  private readonly bodyFiles = new TempBodyFile()

  constructor(props: GhOwnerAttachmentUploaderProps) {
    const parsed = GhOwnerAttachmentUploaderPropsSchema.parse(props)
    this.repo = parsed.repo
    this.execFile = parsed.execFile
  }

  /**
   * Sends every attachment in a single `gh pr edit --attach` call, so a failure marks all of them unsent with the
   * same reason. The rendered body is passed again so gh rewrites its `![caption](path)` references to the uploaded
   * URLs. Makes no call when there is nothing to attach.
   */
  async upload(number: number, attach: readonly string[], body: string): Promise<UnsentAttachment[]> {
    if (attach.length === 0) return []

    try {
      await this.bodyFiles.with(body, (bodyFile) =>
        this.execFile(
          'gh',
          ['pr', 'edit', String(number), '--repo', this.repo, '--body-file', bodyFile, ...attach.flatMap((spec) => ['--attach', spec])],
          { asOwner: true },
        ),
      )
      return []
    } catch (err) {
      const reason = new GhCommandFailure({ error: err }).describe()
      return attach.map((attachment) => ({ attachment, reason }))
    }
  }
}
