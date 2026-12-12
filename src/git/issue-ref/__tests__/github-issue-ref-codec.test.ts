import { describe, it, expect } from "vitest";
import { GitHubIssueRefCodec } from "../github-issue-ref-codec.js";

const codec = new GitHubIssueRefCodec({ owner: "Acme", repo: "Proj" });

describe("GitHubIssueRefCodec.parse", () => {
  it.each([
    ["12", { owner: "Acme", repo: "Proj", number: 12 }],
    ["#12", { owner: "Acme", repo: "Proj", number: 12 }],
    ["other-org/dash.app#842", { owner: "other-org", repo: "dash.app", number: 842 }],
  ])("reads %s", (id, ref) => {
    expect(codec.parse(id)).toEqual(ref);
  });

  it.each([
    "",
    "PROJ-12",
    "other/repo",
    "other/repo#",
    "#",
    "1.5",
    "../..#5",
    "./x#1",
    "-a/b#1",
    "a-/b#1",
    `${"a".repeat(40)}/b#1`,
  ])("rejects %j", (id) => {
    expect(() => codec.parse(id)).toThrow("is not a GitHub issue id");
  });
});

describe("GitHubIssueRefCodec.format", () => {
  it("writes a bare number for the configured repository in any letter case", () => {
    expect(codec.format({ owner: "acme", repo: "PROJ", number: 12 })).toBe("12");
  });

  it("qualifies an issue from another repository", () => {
    expect(codec.format({ owner: "acme", repo: "dash", number: 12 })).toBe("acme/dash#12");
  });

  it("reads the repository from a REST repository_url", () => {
    expect(codec.formatFromRepositoryUrl("https://api.github.com/repos/Acme/Proj", 3)).toBe("3");
    expect(codec.formatFromRepositoryUrl("https://api.github.com/repos/acme/dash", 3)).toBe(
      "acme/dash#3",
    );
  });

  it("rejects a repository_url it cannot read instead of assuming the configured repository", () => {
    expect(() => codec.formatFromRepositoryUrl("not-a-url", 3)).toThrow(
      "is not a GitHub repository URL",
    );
  });
});

describe("GitHubIssueRefCodec.foreignRepository", () => {
  it("is null for the configured repository in any letter case", () => {
    expect(codec.foreignRepository({ owner: "acme", repo: "PROJ" })).toBeNull();
  });

  it("names another repository as owner/repo", () => {
    expect(codec.foreignRepository({ owner: "other", repo: "dash" })).toBe("other/dash");
  });
});
