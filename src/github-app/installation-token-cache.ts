import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { CachedInstallationTokenSchema, type CachedInstallationToken } from "./installation-token.schema.js";
import { FlightRulesHome } from "../shared/flight-rules-home/flight-rules-home.js";

/** A slug becomes a file name, so it may hold no path separators or dots. */
export const BotSlugSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/);
const BotUserFileSchema = z.object({ id: z.number().int().positive() });

const InstallationIdsSchema = z.record(z.string(), z.number());

const FileCachePropsSchema = z.object({
  flightRulesHome: z.instanceof(FlightRulesHome).default(() => new FlightRulesHome()),
});
export type FileInstallationTokenCacheProps = z.input<typeof FileCachePropsSchema>;

/** Keeps installation tokens under `$FLIGHT_RULES_HOME/github-app/<app id>/`. */
export class FileInstallationTokenCache {
  private readonly flightRulesHome: FlightRulesHome;

  constructor(props: FileInstallationTokenCacheProps = {}) {
    this.flightRulesHome = FileCachePropsSchema.parse(props).flightRulesHome;
  }

  readToken(appId: number, installationId: number): CachedInstallationToken | undefined {
    const parsed = CachedInstallationTokenSchema.safeParse(this.readJson(this.tokenFile(appId, installationId)));
    return parsed.success ? parsed.data : undefined;
  }

  writeToken(appId: number, installationId: number, token: CachedInstallationToken): void {
    this.writeJson(this.tokenFile(appId, installationId), CachedInstallationTokenSchema.parse(token));
  }

  evictToken(appId: number, installationId: number): void {
    rmSync(this.tokenFile(appId, installationId), { force: true });
  }

  readInstallationId(appId: number, repo: string): number | undefined {
    return this.readIds(appId)[repo];
  }

  writeInstallationId(appId: number, repo: string, installationId: number): void {
    this.writeJson(this.idsFile(appId), { ...this.readIds(appId), [repo]: installationId });
  }

  evictInstallationId(appId: number, repo: string): void {
    const rest = Object.entries(this.readIds(appId)).filter(([name]) => name !== repo);
    this.writeJson(this.idsFile(appId), Object.fromEntries(rest));
  }

  readBotUserId(appId: number, slug: string): number | undefined {
    const checked = BotSlugSchema.safeParse(slug);
    if (!checked.success) return undefined;
    const parsed = BotUserFileSchema.safeParse(this.readJson(this.botUserFile(appId, checked.data)));
    return parsed.success ? parsed.data.id : undefined;
  }

  writeBotUserId(appId: number, slug: string, id: number): void {
    this.writeJson(this.botUserFile(appId, BotSlugSchema.parse(slug)), BotUserFileSchema.parse({ id }));
  }

  private readIds(appId: number): Record<string, number> {
    const parsed = InstallationIdsSchema.safeParse(this.readJson(this.idsFile(appId)));
    return parsed.success ? parsed.data : {};
  }

  private folder(appId: number): string {
    return this.flightRulesHome.path("github-app", String(appId));
  }

  private tokenFile(appId: number, installationId: number): string {
    return join(this.folder(appId), `${installationId}.json`);
  }

  private botUserFile(appId: number, slug: string): string {
    return join(this.folder(appId), `bot-user-${slug}.json`);
  }

  private idsFile(appId: number): string {
    return join(this.folder(appId), "installations.json");
  }

  private readJson(path: string): unknown {
    try {
      return JSON.parse(readFileSync(path, "utf-8"));
    } catch {
      return undefined;
    }
  }

  private writeJson(path: string, value: unknown): void {
    const folder = join(path, "..");
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const temp = join(folder, `.${randomBytes(6).toString("hex")}.tmp`);
    try {
      writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
      renameSync(temp, path);
    } catch (error) {
      rmSync(temp, { force: true });
      throw error;
    }
  }
}
