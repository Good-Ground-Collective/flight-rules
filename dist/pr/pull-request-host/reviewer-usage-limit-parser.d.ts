import type { ReviewerUsageLimit } from './pull-request-signals.schema.js';
/** Reads the usage-limit summary the review bot writes into its state comment. When the bot's title wording changes nothing is detected and the verdict counts as an ordinary INCOMPLETE. */
export declare class ReviewerUsageLimitParser {
    /** The usage limit a state comment reports, or null when its title line is not the bot's usage-limit title. */
    parse(body: string): ReviewerUsageLimit | null;
}
