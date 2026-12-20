import { z } from "zod";
import { type CachedInstallationToken } from "./installation-token.schema.js";
import { FlightRulesHome } from "../shared/flight-rules-home/flight-rules-home.js";
/** A slug becomes a file name, so it may hold no path separators or dots. */
export declare const BotSlugSchema: z.ZodString;
declare const FileCachePropsSchema: z.ZodObject<{
    flightRulesHome: z.ZodDefault<z.ZodInstanceOf<FlightRulesHome>>;
}, z.core.$strip>;
export type FileInstallationTokenCacheProps = z.input<typeof FileCachePropsSchema>;
/** Keeps installation tokens under `$FLIGHT_RULES_HOME/github-app/<app id>/`. */
export declare class FileInstallationTokenCache {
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
