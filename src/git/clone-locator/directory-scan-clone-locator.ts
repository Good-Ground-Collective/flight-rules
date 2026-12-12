import { readFile, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import { GitRemoteUrlSchema } from '../remote-url/git-remote-url.schema.js'
import type { CloneLocator } from './clone-locator.js'
import type { CloneLocation } from './clone-locator.schema.js'
import { RepositorySlugSchema } from '../repository/repository-slug.schema.js'

const maxDepth = 4
const skippedDirectories = new Set(['node_modules', '.cleanup-backups'])
const originSection = /^\s*\[\s*remote\s+"origin"\s*\]/
const anySection = /^\s*\[/
const urlLine = /^\s*url\s*=\s*(.+?)\s*$/

const PropsSchema = z.object({
  roots: z.array(z.string().min(1)).default(['Developer']).describe('Directories scanned for clones; a leading tilde and relative paths resolve against home'),
  repositories: z.record(RepositorySlugSchema, z.string().min(1)).default({}).describe('Explicit owner/repo to clone path entries; they win over the scan'),
  home: z.string().min(1).default(homedir).describe("The developer's home directory"),
})

export type DirectoryScanCloneLocatorProps = z.input<typeof PropsSchema>

/**
 * Finds clones by scanning the configured roots for main checkouts whose
 * `origin` remote names the repository. The owner and name decide a match, so
 * SSH host aliases still match and a fork, which has a different owner, does
 * not. Each root is scanned at most once per instance.
 */
export class DirectoryScanCloneLocator implements CloneLocator {
  private readonly props: z.output<typeof PropsSchema>
  private index: Promise<Map<string, string[]>> | undefined

  constructor(props: DirectoryScanCloneLocatorProps = {}) {
    this.props = PropsSchema.parse(props)
  }

  async locate(repository: string): Promise<CloneLocation> {
    const slug = RepositorySlugSchema.parse(repository.trim())
    const key = slug.toLowerCase()
    const configured = Object.entries(this.props.repositories).find(([name]) => name.toLowerCase() === key)

    if (configured !== undefined) return this.checkConfigured(slug, key, this.resolveHomePath(configured[1]))

    const paths = (await this.scannedClones()).get(key) ?? []
    if (paths.length === 0) return { repository: slug, status: 'missing', paths: [] }
    if (paths.length === 1) return { repository: slug, status: 'found', paths }
    return { repository: slug, status: 'ambiguous', paths }
  }

  private async checkConfigured(slug: string, key: string, path: string): Promise<CloneLocation> {
    const origin = await this.originOf(path)
    if (origin === key) return { repository: slug, status: 'found', paths: [path] }

    const reason =
      origin === undefined
        ? `${path} is not a main checkout with an origin remote`
        : `${path} is a clone of ${origin}, not ${key}`
    return { repository: slug, status: 'ambiguous', paths: [path], reason }
  }

  private scannedClones(): Promise<Map<string, string[]>> {
    this.index ??= this.scanRoots()
    return this.index
  }

  private async scanRoots(): Promise<Map<string, string[]>> {
    const index = new Map<string, string[]>()
    for (const root of this.props.roots) await this.scan(this.resolveHomePath(root), 0, index)

    for (const paths of index.values()) paths.sort()
    return index
  }

  private async scan(directory: string, depth: number, index: Map<string, string[]>): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true }).catch(() => [])
    const marker = entries.find((entry) => entry.name === '.git')

    if (marker?.isDirectory() === true) {
      const origin = await this.originOf(directory)
      if (origin !== undefined) {
        const paths = index.get(origin) ?? []
        if (!paths.includes(directory)) index.set(origin, [...paths, directory])
      }
      return
    }
    if (marker !== undefined || depth >= maxDepth) return

    for (const entry of entries) {
      const descend = entry.isDirectory() && !entry.name.startsWith('.') && !skippedDirectories.has(entry.name)
      if (descend) await this.scan(join(directory, entry.name), depth + 1, index)
    }
  }

  private async originOf(directory: string): Promise<string | undefined> {
    const contents = await readFile(join(directory, '.git', 'config'), 'utf8').catch(() => '')
    const remote = GitRemoteUrlSchema.safeParse(this.originUrl(contents))
    return remote.success ? `${remote.data.owner}/${remote.data.name}` : undefined
  }

  private originUrl(gitConfig: string): string {
    let inOrigin = false
    for (const line of gitConfig.split('\n')) {
      if (originSection.test(line)) inOrigin = true
      else if (anySection.test(line)) inOrigin = false
      else if (inOrigin) {
        const url = urlLine.exec(line)
        if (url !== null) return url[1] ?? ''
      }
    }
    return ''
  }

  private resolveHomePath(path: string): string {
    if (path === '~') return this.props.home
    if (path.startsWith('~/')) return join(this.props.home, path.slice(2))
    return resolve(this.props.home, path)
  }
}
