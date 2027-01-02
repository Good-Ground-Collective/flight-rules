import { z } from "zod";
export declare const NativeHostHomeFolderPropsSchema: z.ZodObject<{
    host: z.ZodEnum<{
        claude: "claude";
        codex: "codex";
    }>;
    env: z.ZodRecord<z.ZodString, z.ZodOptional<z.ZodString>>;
    home: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export type NativeHostHomeFolderProps = z.input<typeof NativeHostHomeFolderPropsSchema>;
