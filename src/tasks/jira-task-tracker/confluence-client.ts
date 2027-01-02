import { z } from 'zod'

import { SigningAtlassianTransport, type AtlassianTransport } from './jira-connection/atlassian-transport.js'
import { UnapprovedConfluenceError } from './jira-connection/jira-connection-errors.js'
import { JiraConnectionPropsSchema, type JiraConnection } from './jira-connection/jira-connection.schema.js'

const attachmentXsrfHeader = 'no-check'

const ConfluenceErrorBodySchema = z.object({
  errors: z
    .array(z.object({ title: z.string().optional(), detail: z.string().optional() }))
    .optional()
    .catch(undefined),
  message: z.string().optional(),
})

/**
 * Confluence Cloud REST API v2 client, signed in the same way as Jira. {@link siteBaseUrl} is the
 * site's `/wiki` address whichever address requests go to, so that callers can assemble a page's
 * human URL from its relative `_links.webui`.
 */
export class ConfluenceClient {
  readonly siteBaseUrl: string
  private readonly transport: AtlassianTransport
  private readonly baseUrl: string
  private readonly legacyBaseUrl: string
  private readonly approved: boolean

  constructor(props: JiraConnection) {
    const connection = JiraConnectionPropsSchema.parse(props)
    this.transport = new SigningAtlassianTransport(connection)
    this.approved = !('accessToken' in connection && connection.confluenceApproved === false)
    this.siteBaseUrl = `https://${connection.host}/wiki`
    const apiBase = `${this.transport.apiBase('confluence')}/wiki`
    this.baseUrl = `${apiBase}/api/v2`
    this.legacyBaseUrl = `${apiBase}/rest/api`
  }

  async request<T>(
    method: string,
    path: string,
    body?: unknown,
    params?: Record<string, string | number>,
  ): Promise<T> {
    if (!this.approved) throw new UnapprovedConfluenceError()

    const url = new URL(`${this.baseUrl}${path}`)
    if (params) Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)))

    const res = await this.transport.send(url.toString(), {
      method,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })

    if (!res.ok) await this.throwApiError(res)
    const text = await res.text()
    // JSON.parse is lib-typed `any` (assignable to T without an assertion, which
    // the repo's eslint bans); undici's res.json() is `unknown` and would not be.
    const data: T = text.length > 0 ? JSON.parse(text) : undefined
    return data
  }

  /**
   * Uploads files as page attachments. v2 has no upload endpoint, so this targets the v1
   * `/rest/api` path, which demands the `X-Atlassian-Token: no-check` XSRF opt-out; `Content-Type`
   * is left unset so undici writes the multipart boundary itself.
   */
  async upload<T>(path: string, files: File[]): Promise<T> {
    if (!this.approved) throw new UnapprovedConfluenceError()

    const form = new FormData()
    files.forEach((file) => form.append('file', file, file.name))

    const res = await this.transport.send(`${this.legacyBaseUrl}${path}`, {
      method: 'PUT',
      headers: {
        Accept: 'application/json',
        'X-Atlassian-Token': attachmentXsrfHeader,
      },
      body: form,
    })

    if (!res.ok) await this.throwApiError(res)
    const text = await res.text()
    const data: T = text.length > 0 ? JSON.parse(text) : undefined
    return data
  }

  private async throwApiError(res: Response): Promise<never> {
    const parsed: unknown = await res.json().catch(() => undefined)
    const body = ConfluenceErrorBodySchema.catch({}).parse(parsed)
    const detail = body.errors?.map((e) => e.detail ?? e.title).filter(Boolean).join('; ') ?? body.message ?? ''
    throw new Error(`Confluence API ${res.status}${detail ? `: ${detail}` : ''}`)
  }
}
