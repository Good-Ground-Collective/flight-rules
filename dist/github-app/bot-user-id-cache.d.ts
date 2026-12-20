/** Where a bot user id is kept between runs. */
export interface BotUserIdCache {
    readBotUserId(appId: number, slug: string): number | undefined;
    writeBotUserId(appId: number, slug: string, id: number): void;
}
