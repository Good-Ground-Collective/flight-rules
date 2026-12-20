import { z } from "zod";

export const BotSlugSchema = z
  .string()
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/)
  .describe("A slug becomes a file name, so it may hold no path separators or dots.");

export const BotUserSchema = z.object({ id: z.number().int().positive() });

/** Where a bot user id is kept between runs. */
export interface BotUserIdCache {
  readBotUserId(appId: number, slug: string): number | undefined;
  writeBotUserId(appId: number, slug: string, id: number): void;
}

export const BotUserIdCacheSchema = z.custom<BotUserIdCache>((value) =>
  z.object({ readBotUserId: z.function(), writeBotUserId: z.function() }).safeParse(value).success,
);
