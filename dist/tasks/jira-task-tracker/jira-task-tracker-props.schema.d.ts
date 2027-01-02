import { z } from "zod";
import type { TicketShapeStore } from "../ticket-shape/ticket-shape-store.js";
/** What {@link JiraTaskTracker} is built from. Keys it does not know are dropped, so a caller may pass a wider object. */
export declare const JiraTaskTrackerPropsSchema: z.ZodObject<{
    project: z.ZodString;
    jpdProject: z.ZodOptional<z.ZodString>;
    confluenceSpaceKey: z.ZodOptional<z.ZodString>;
    ticketShapes: z.ZodOptional<z.ZodCustom<TicketShapeStore, TicketShapeStore>>;
    host: z.ZodString;
    email: z.ZodString;
    token: z.ZodString;
}, z.core.$strip>;
