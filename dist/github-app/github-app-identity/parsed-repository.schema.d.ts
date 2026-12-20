import type { z } from "zod";
export declare const ParsedRepositorySchema: z.ZodPipe<z.ZodString, z.ZodTransform<{
    slug: string;
    owner: string;
    name: string;
}, string>>;
export type ParsedRepository = z.output<typeof ParsedRepositorySchema>;
