import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { AttributionStripper } from '../../shared/attribution-stripper/attribution-stripper.js'
import { appVersion, devAppVersion } from '../../version.js'
import { CoAuthorTrailers } from './co-author-trailers.js'
import {
  CommitMessageBuilderPropsSchema,
  CommitMessageHeaderSchema,
  CommitMessageInputSchema,
  type CommitMessageBuilderProps,
  type CommitMessageInput,
} from './commit-message.schema.js'
export { CommitMessageInputSchema }

export interface CommitMessageBuilder {
  build(input: CommitMessageInput): string
}

export class DefaultCommitMessageBuilder implements CommitMessageBuilder {
  private readonly pluginVersion: string
  private readonly harnessVersion: string | undefined
  private readonly stripper = new AttributionStripper()

  constructor(props: CommitMessageBuilderProps) {
    const parsed = CommitMessageBuilderPropsSchema.parse(props)
    this.pluginVersion = DefaultCommitMessageBuilder.readPluginVersion(parsed.binPath, parsed.appVersion ?? appVersion)
    this.harnessVersion = DefaultCommitMessageBuilder.parseHarnessVersion(parsed.agentEnv)
  }

  build(input: CommitMessageInput): string {
    const sections: string[] = []

    const headerValidation = CommitMessageHeaderSchema.safeParse(
      `${input.type}(${input.scope}): ${input.description}`
    )

    if (!headerValidation.success) throw headerValidation.error;
    sections.push(`${headerValidation.data}\n`)


    // A blank body would leave an empty paragraph before the trailers, and
    // Claude Code's own attribution trailers are never carried into history.
    const body = input.body === undefined ? undefined : this.stripper.strip(input.body).trim()
    if (body !== undefined && body !== '') {
      sections.push(`${body}\n`)
    }

    const trailers: string[] = [];
    trailers.push(...new CoAuthorTrailers({ footers: input.footers, coAuthors: input.coAuthors }).list())
    trailers.push(
      `Flight-Rules-Version: ${this.pluginVersion}`,
      ...(this.harnessVersion !== undefined ? [`Harness-Version: ${this.harnessVersion}`] : []),
      ...(input.model !== undefined ? [`Model-Used: ${input.model}`] : [])
    )
    
    sections.push(trailers.join('\n'))

    return sections.join('\n')
  }
 
  /**
   * The version built into the bundle, since an installed plugin ships no package.json beside its binary; a run
   * from source has only the dev placeholder, so it falls back to the package.json above the binary.
   */
  private static readPluginVersion(binPath: string, builtVersion: string): string {
    if (builtVersion !== devAppVersion) return builtVersion
    try {
      const pkgPath = join(dirname(binPath), '..', 'package.json')
      const parsed: unknown = JSON.parse(readFileSync(pkgPath, 'utf-8'))
      if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'version' in parsed &&
        typeof parsed.version === 'string'
      ) {
        return parsed.version
      }
      return 'unknown'
    } catch {
      return 'unknown'
    }
  }

  private static parseHarnessVersion(agentEnv: string | undefined): string | undefined {
    if (!agentEnv) return undefined
    const match = /^(.+)_(\d+-\d+-\d+)_agent$/.exec(agentEnv)
    if (match?.[1] === undefined || match?.[2] === undefined) return undefined
    return `${match[1]}@${match[2].replace(/-/g, '.')}`
  }
}
