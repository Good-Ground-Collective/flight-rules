import { z } from "zod";
export declare const NativeHostSchema: z.ZodEnum<{
    claude: "claude";
    codex: "codex";
}>;
export type NativeHost = z.infer<typeof NativeHostSchema>;
