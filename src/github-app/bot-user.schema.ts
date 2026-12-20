import { z } from "zod";
import type { BotUserIdCache } from "./bot-user-id-cache.js";

export const BotSlugSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/)
  .describe("A slug becomes a file name, so it may hold no path separators or dots.");

export const BotUserSchema = z.object({ id: z.number().int().positive() });

export const BotUserIdCacheSchema = z.custom<BotUserIdCache>((value) =>
  z.object({ readBotUserId: z.function(), writeBotUserId: z.function() }).safeParse(value).success,
);
