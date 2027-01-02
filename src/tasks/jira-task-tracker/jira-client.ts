import { z } from 'zod'

import { SigningAtlassianTransport, type AtlassianTransport } from './jira-connection/atlassian-transport.js'
import { JiraConnectionPropsSchema, type JiraConnection } from './jira-connection/jira-connection.schema.js'
import { JiraApiError } from './jira-api-error.js'

const attachmentXsrfHeader = 'no-check'
const redirectStatuses = new Set([301, 302, 303, 307, 308])

const JiraErrorBodySchema = z.object({
  errorMessages: z.array(z.string()).optional(),
  // Caught per-field so an off-contract `errors` map cannot discard a valid sibling `errorMessages`.
  errors: z.record(z.string(), z.string()).optional().catch(undefined),
  message: z.string().optional(),
})

export class JiraClient {
  private readonly transport: AtlassianTransport
  private readonly baseUrl: string

  constructor(props: JiraConnection) {
    this.transport = new SigningAtlassianTransport(JiraConnectionPropsSchema.parse(props))
    this.baseUrl = `${this.transport.apiBase('jira')}/rest/api/3`
  }

  async request<T>(
    method: string,
    path: string,
    body?: unknown,
    params?: Record<string, string | number>,
    signal?: AbortSignal,
  ): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`)
    if (params) Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)))

    const res = await this.transport.send(url.toString(), {
      method,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      ...(signal === undefined ? {} : { signal }),
    })

    if (!res.ok) await this.throwApiError(res)
    const text = await res.text()
    // JSON.parse is lib-typed `any` (assignable to T without an assertion, which
    // the repo's eslint bans); undici's res.json() is `unknown` and would not be.
    const data: T = text.length > 0 ? JSON.parse(text) : undefined
    return data
  }

  /**
   * Uploads files as a multipart attachment. Jira's attachment endpoint demands the
   * `X-Atlassian-Token: no-check` XSRF opt-out, and `Content-Type` is left unset so undici
   * writes the multipart boundary itself — setting it by hand would drop the boundary.
   */
  async upload<T>(path: string, files: File[]): Promise<T> {
    const form = new FormData()
    files.forEach((file) => form.append('file', file, file.name))

    const res = await this.transport.send(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'X-Atlassian-Token': attachmentXsrfHeader,
      },
      body: form,
    })

    if (!res.ok) await this.throwApiError(res)
    const text = await res.text()
    // JSON.parse is lib-typed `any` (assignable to T without an assertion, which
    // the repo's eslint bans); undici's res.json() is `unknown` and would not be.
    const data: T = text.length > 0 ? JSON.parse(text) : undefined
    return data
  }

  /**
   * Resolves the `Location` a Jira redirect points at without following it. undici surfaces the
   * real 3xx (not an opaque redirect) under `redirect: 'manual'`, so the status and header are
   * readable; a 3xx leaves `res.ok` false, hence the explicit redirect-status allowance.
   */
  async locationFor(path: string): Promise<string> {
    const res = await this.transport.send(`${this.baseUrl}${path}`, {
      method: 'GET',
      redirect: 'manual',
    })

    if (!res.ok && !redirectStatuses.has(res.status)) await this.throwApiError(res)

    const location = res.headers.get('location')
    // The body is unused on this path; release it so undici doesn't hold the connection open.
    await res.body?.cancel()
    if (location === null) {
      throw new JiraApiError(res.status, [`Jira returned no Location header for ${path}`], {})
    }
    return location
  }

  private async throwApiError(res: Response): Promise<never> {
    const parsed: unknown = await res.json().catch(() => undefined)
    const body = JiraErrorBodySchema.catch({}).parse(parsed)
    const messages = body.errorMessages ?? (body.message ? [body.message] : [])
    const fieldErrors = body.errors ?? {}
    throw new JiraApiError(res.status, messages, fieldErrors)
  }
}
