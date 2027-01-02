import { AttributionStripper } from "../shared/attribution-stripper/attribution-stripper.js";

export interface PullRequestText {
  /** The text with its attribution lines removed; text with nothing but whitespace left becomes empty. */
  withoutAttribution(text: string): string;
  /** Why text with nothing left is rejected: it was written blank, or held only attribution lines. */
  emptyReason(text: string): string;
}

export class UnattributedPullRequestText implements PullRequestText {
  private readonly stripper = new AttributionStripper();

  withoutAttribution(text: string): string {
    const stripped = this.stripper.strip(text);
    return stripped.trim() === "" ? "" : stripped;
  }

  emptyReason(text: string): string {
    return this.stripper.strip(text) === text ? "the text is blank" : "no text is left once attribution lines are removed";
  }
}

export const pullRequestText: PullRequestText = new UnattributedPullRequestText();
