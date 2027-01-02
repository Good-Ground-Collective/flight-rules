import { z } from "zod";
import { JiraApiError } from "./jira-api-error.js";
import type { JiraAttachment } from "./jira-interfaces.js";
import type { MediaLookup } from "./markdown-adf.js";

/** The one Jira call media resolution needs: where an attachment's content URL redirects to. */
export interface AttachmentLocator {
  locationFor(path: string): Promise<string>;
}

export interface IssueMediaResolver {
  /** Media for the attachments a body shows as images, keyed for the markdown converter. */
  resolveShown(body: string, attachments: readonly JiraAttachment[]): Promise<MediaLookup>;
  /** The media UUID of one attachment; throws when Jira does not serve it from its media store. */
  resolveUuid(attachmentId: string): Promise<string>;
}

const JiraIssueMediaResolverPropsSchema = z.object({
  client: z.custom<AttachmentLocator>((value) => typeof value === "object" && value !== null),
});
export type JiraIssueMediaResolverProps = z.input<typeof JiraIssueMediaResolverPropsSchema>;

/**
 * Anchored to the full pathname so only an exact `/file/<uuid>/binary` matches: a
 * login redirect, a trailing suffix (`/binary-invalid`), or extra path segments
 * must not yield a bogus UUID. Query strings live outside the pathname, so the
 * real media URL (`.../file/<uuid>/binary?token=...`) still matches.
 */
const mediaFilePath = /^\/file\/([0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12})\/binary$/;

/** Base for resolving a relative Location; absolute Jira media URLs keep their own origin. */
const mediaLocationBase = "https://media.invalid/";

/** The target of a markdown image. */
const imageTarget = /!\[(?:\\.|[^\]\\])*\]\(([^)\s]+)/g;

const attachmentPrefix = /^attachment:/;

/** How an image reads back when its filename is unknown: the target already is the media UUID. */
const mediaUuid = /^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/;

/**
 * Finds the media UUIDs Jira's inline media nodes address attachments by. Jira
 * only reveals a UUID in the redirect it issues for an attachment's content URL,
 * so each one costs a request; only files the body shows as images are looked up,
 * and the newest wins when several share a filename. An attachment Jira refuses
 * to locate, or serves from somewhere other than its media store, is left out, so
 * its image stays literal text instead of failing the write. A refused sign-in is
 * the exception: it says nothing about the attachment, so it is reported.
 */
export class JiraIssueMediaResolver implements IssueMediaResolver {
  private readonly client: AttachmentLocator;

  constructor(props: JiraIssueMediaResolverProps) {
    this.client = JiraIssueMediaResolverPropsSchema.parse(props).client;
  }

  async resolveShown(body: string, attachments: readonly JiraAttachment[]): Promise<MediaLookup> {
    const shown = this.shownNames(body);
    const lookup: MediaLookup = {};
    for (const name of shown) {
      if (mediaUuid.test(name)) lookup[name] = { mediaUuid: name, collection: "" };
    }

    await Promise.all(
      [...this.newestByName(attachments, shown)].map(async ([filename, { id }]) => {
        const uuid = await this.findUuid(id);
        if (uuid !== undefined) lookup[filename] = { mediaUuid: uuid, collection: "" };
      }),
    );
    return lookup;
  }

  async resolveUuid(attachmentId: string): Promise<string> {
    const location = await this.client.locationFor(this.contentPath(attachmentId));
    const uuid = this.extractUuid(location);
    if (uuid === undefined) {
      throw new Error(
        `Jira did not redirect attachment ${attachmentId} to a media file URL, so it cannot be embedded inline (${this.describeHost(location)})`,
      );
    }
    return uuid;
  }

  private shownNames(body: string): Set<string> {
    const names = new Set<string>();
    for (const [, target] of body.matchAll(imageTarget)) {
      if (target === undefined) continue;
      const path = target.replace(attachmentPrefix, "");
      names.add(path.slice(path.lastIndexOf("/") + 1));
    }
    return names;
  }

  private newestByName(
    attachments: readonly JiraAttachment[],
    shown: ReadonlySet<string>,
  ): Map<string, JiraAttachment> {
    const newest = new Map<string, JiraAttachment>();
    for (const attachment of attachments) {
      const { filename } = attachment;
      if (filename === undefined || !shown.has(filename)) continue;
      const known = newest.get(filename);
      if (known === undefined || Number(attachment.id) > Number(known.id)) newest.set(filename, attachment);
    }
    return newest;
  }

  private async findUuid(attachmentId: string): Promise<string | undefined> {
    try {
      return this.extractUuid(await this.client.locationFor(this.contentPath(attachmentId)));
    } catch (error) {
      if (error instanceof JiraApiError && error.status !== 401) return undefined;
      throw error;
    }
  }

  private contentPath(attachmentId: string): string {
    return `/attachment/content/${attachmentId}`;
  }

  /** An attachment address can carry a token that opens the file, so only its host is ever repeated. */
  private describeHost(location: string): string {
    const host = URL.canParse(location) ? new URL(location).host : "";
    return host === "" ? "the address names no readable host" : `host: ${host}`;
  }

  private extractUuid(location: string): string | undefined {
    let pathname: string;
    try {
      pathname = new URL(location, mediaLocationBase).pathname;
    } catch {
      return undefined;
    }
    return mediaFilePath.exec(pathname)?.[1];
  }
}
