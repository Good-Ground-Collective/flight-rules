import { z } from "zod";
export declare const TokenFilePropsSchema: z.ZodObject<{
    path: z.ZodString;
}, z.core.$strip>;
export type TokenFileProps = z.input<typeof TokenFilePropsSchema>;
