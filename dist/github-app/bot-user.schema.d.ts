import { z } from "zod";
import type { BotUserIdCache } from "./bot-user-id-cache.js";
export declare const BotSlugSchema: z.ZodString;
export declare const BotUserSchema: z.ZodObject<{
    id: z.ZodNumber;
}, z.core.$strip>;
export declare const BotUserIdCacheSchema: z.ZodCustom<BotUserIdCache, BotUserIdCache>;
