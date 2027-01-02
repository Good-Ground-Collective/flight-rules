import { z } from "zod";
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
declare const JiraIssueMediaResolverPropsSchema: z.ZodObject<{
    client: z.ZodCustom<AttachmentLocator, AttachmentLocator>;
}, z.core.$strip>;
export type JiraIssueMediaResolverProps = z.input<typeof JiraIssueMediaResolverPropsSchema>;
/**
 * Finds the media UUIDs Jira's inline media nodes address attachments by. Jira
 * only reveals a UUID in the redirect it issues for an attachment's content URL,
 * so each one costs a request; only files the body shows as images are looked up,
 * and the newest wins when several share a filename. An attachment Jira refuses
 * to locate, or serves from somewhere other than its media store, is left out, so
 * its image stays literal text instead of failing the write. A refused sign-in is
 * the exception: it says nothing about the attachment, so it is reported.
 */
export declare class JiraIssueMediaResolver implements IssueMediaResolver {
    private readonly client;
    constructor(props: JiraIssueMediaResolverProps);
    resolveShown(body: string, attachments: readonly JiraAttachment[]): Promise<MediaLookup>;
    resolveUuid(attachmentId: string): Promise<string>;
    private shownNames;
    private newestByName;
    private findUuid;
    private contentPath;
    /** An attachment address can carry a token that opens the file, so only its host is ever repeated. */
    private describeHost;
    private extractUuid;
}
export {};
