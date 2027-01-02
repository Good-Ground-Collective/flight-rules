import { z } from "zod";
import { NativeHostSchema } from "./native-host.schema.js";

export const NativeHostHomeFolderPropsSchema = z.object({
  host: NativeHostSchema,
  env: z.record(z.string(), z.string().optional()),
  home: z.string().optional().describe("The user's home directory; `HOME` from env, then the account's, when absent"),
});

export type NativeHostHomeFolderProps = z.input<typeof NativeHostHomeFolderPropsSchema>;
