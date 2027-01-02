import { z } from "zod";
import type { TicketShapeStore } from "../ticket-shape/ticket-shape-store.js";
export declare const ApiTokenJiraTaskTrackerPropsSchema: z.ZodObject<{
    project: z.ZodString;
    jpdProject: z.ZodOptional<z.ZodString>;
    confluenceSpaceKey: z.ZodOptional<z.ZodString>;
    ticketShapes: z.ZodOptional<z.ZodCustom<TicketShapeStore, TicketShapeStore>>;
    defaultReporter: z.ZodOptional<z.ZodString>;
    host: z.ZodString;
    email: z.ZodString;
    token: z.ZodString;
}, z.core.$strip>;
export declare const OAuthJiraTaskTrackerPropsSchema: z.ZodObject<{
    project: z.ZodString;
    jpdProject: z.ZodOptional<z.ZodString>;
    confluenceSpaceKey: z.ZodOptional<z.ZodString>;
    ticketShapes: z.ZodOptional<z.ZodCustom<TicketShapeStore, TicketShapeStore>>;
    defaultReporter: z.ZodOptional<z.ZodString>;
    host: z.ZodString;
    cloudId: z.ZodGUID;
    accessToken: z.ZodCustom<(refused?: string) => Promise<string>, (refused?: string) => Promise<string>>;
    confluenceApproved: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>;
/** What {@link JiraTaskTracker} is built from. Keys it does not know are dropped, so a caller may pass a wider object. */
export declare const JiraTaskTrackerPropsSchema: z.ZodUnion<readonly [z.ZodObject<{
    project: z.ZodString;
    jpdProject: z.ZodOptional<z.ZodString>;
    confluenceSpaceKey: z.ZodOptional<z.ZodString>;
    ticketShapes: z.ZodOptional<z.ZodCustom<TicketShapeStore, TicketShapeStore>>;
    defaultReporter: z.ZodOptional<z.ZodString>;
    host: z.ZodString;
    cloudId: z.ZodGUID;
    accessToken: z.ZodCustom<(refused?: string) => Promise<string>, (refused?: string) => Promise<string>>;
    confluenceApproved: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strip>, z.ZodPipe<z.ZodObject<{
    accessToken: z.ZodOptional<z.ZodUndefined>;
}, z.core.$loose>, z.ZodObject<{
    project: z.ZodString;
    jpdProject: z.ZodOptional<z.ZodString>;
    confluenceSpaceKey: z.ZodOptional<z.ZodString>;
    ticketShapes: z.ZodOptional<z.ZodCustom<TicketShapeStore, TicketShapeStore>>;
    defaultReporter: z.ZodOptional<z.ZodString>;
    host: z.ZodString;
    email: z.ZodString;
    token: z.ZodString;
}, z.core.$strip>>]>;
