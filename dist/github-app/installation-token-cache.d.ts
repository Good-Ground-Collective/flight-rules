import { z } from "zod";
import { type CachedInstallationToken } from "./installation-token.schema.js";
import { FlightRulesHome } from "../shared/flight-rules-home/flight-rules-home.js";
import type { BotUserIdCache } from "./bot-user-id-cache.js";
declare const FileCachePropsSchema: z.ZodObject<{
    flightRulesHome: z.ZodDefault<z.ZodInstanceOf<FlightRulesHome>>;
}, z.core.$strip>;
export type FileInstallationTokenCacheProps = z.input<typeof FileCachePropsSchema>;
/** Keeps installation tokens under `$FLIGHT_RULES_HOME/github-app/<app id>/`. */
export declare class FileInstallationTokenCache implements BotUserIdCache {
    private readonly flightRulesHome;
    constructor(props?: FileInstallationTokenCacheProps);
    readToken(appId: number, installationId: number): CachedInstallationToken | undefined;
    writeToken(appId: number, installationId: number, token: CachedInstallationToken): void;
    evictToken(appId: number, installationId: number): void;
    readInstallationId(appId: number, repo: string): number | undefined;
    writeInstallationId(appId: number, repo: string, installationId: number): void;
    evictInstallationId(appId: number, repo: string): void;
    readBotUserId(appId: number, slug: string): number | undefined;
    writeBotUserId(appId: number, slug: string, id: number): void;
    private readIds;
    private folder;
    private tokenFile;
    private botUserFile;
    private idsFile;
    private readJson;
    private writeJson;
}
export {};
