import { z } from "zod";

export const LaunchBoundQaFileSystemPropsSchema = z.object({ root: z.string().min(1) });
