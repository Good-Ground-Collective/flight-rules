import { z } from "zod";
export declare const DesktopBrowserOpenerPropsSchema: z.ZodObject<{
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    platform: z.ZodCustom<NodeJS.Platform, NodeJS.Platform>;
    openPath: z.ZodDefault<z.ZodString>;
}, z.core.$strip>;
export type DesktopBrowserOpenerProps = z.input<typeof DesktopBrowserOpenerPropsSchema>;
