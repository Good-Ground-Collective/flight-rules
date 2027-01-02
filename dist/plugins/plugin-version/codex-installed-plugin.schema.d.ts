import { z } from "zod";
export declare const CodexInstalledPluginPropsSchema: z.ZodObject<{
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
}, z.core.$strip>;
export type CodexInstalledPluginProps = z.input<typeof CodexInstalledPluginPropsSchema>;
