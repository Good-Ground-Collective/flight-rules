import { z } from "zod";

export const SessionStartPayloadSchema = z.looseObject({ cwd: z.string().min(1) });
