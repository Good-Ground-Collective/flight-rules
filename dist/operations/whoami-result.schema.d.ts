import { z } from "zod";
/** What `whoami` reports: the login, kind and id a command acts as. */
export declare const WhoamiResultSchema: z.ZodObject<{
    login: z.ZodString;
    kind: z.ZodEnum<{
        user: "user";
        app: "app";
    }>;
    id: z.ZodNumber;
}, z.core.$strict>;
export type WhoamiResult = z.infer<typeof WhoamiResultSchema>;
