import { describe, expect, it } from "vitest";
import { DefaultMergeCoAuthorResolver } from "../merge-co-author-resolver.js";
import type { GitHubAppIdentity } from "../github-app-identity/github-app-identity.js";

const app = (coAuthor: { name: string; email: string } | undefined): GitHubAppIdentity => ({ coAuthor: () => coAuthor }) as unknown as GitHubAppIdentity;

describe("DefaultMergeCoAuthorResolver", () => {
  const resolver = new DefaultMergeCoAuthorResolver();

  it("returns the app's co-author", () => {
    const coAuthor = { name: "Jo", email: "jo@example.com" };
    expect(resolver.resolve({ kind: "app", app: app(coAuthor) })).toEqual(coAuthor);
  });

  it("returns nothing for an app without a co-author", () => {
    expect(resolver.resolve({ kind: "app", app: app(undefined) })).toBeUndefined();
  });

  it("returns nothing for the owner", () => {
    expect(resolver.resolve({ kind: "owner" })).toBeUndefined();
  });
});
