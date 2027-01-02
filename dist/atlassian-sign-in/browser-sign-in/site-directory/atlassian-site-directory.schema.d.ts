import { z } from "zod";
export declare const AtlassianSiteDirectoryPropsSchema: z.ZodObject<{
    sitesUrl: z.ZodPipe<z.ZodURL, z.ZodTransform<string, string>>;
    timeoutMs: z.ZodInt;
}, z.core.$strip>;
export type AtlassianSiteDirectoryProps = z.input<typeof AtlassianSiteDirectoryPropsSchema>;
/** Atlassian's list, which can name one site several times, once per product's scopes. */
export declare const AccessibleResourcesSchema: z.ZodPipe<z.ZodArray<z.ZodObject<{
    id: z.ZodGUID;
    url: z.ZodURL;
    name: z.ZodString;
    scopes: z.ZodArray<z.ZodString>;
}, z.core.$strip>>, z.ZodTransform<{
    host: string;
    cloudId: string;
    name: string;
    confluence: boolean;
}[], {
    id: string;
    url: string;
    name: string;
    scopes: string[];
}[]>>;
