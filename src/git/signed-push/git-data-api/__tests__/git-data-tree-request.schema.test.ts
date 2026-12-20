import { describe, expect, it } from "vitest";
import { GitDataTreeRequestSchema } from "../git-data-tree-request.schema.js";

const entries = [{ path: "a.txt", mode: "100644", type: "blob" as const, content: "a\n" }];

describe("GitDataTreeRequestSchema", () => {
  it("maps baseTree to the wire base_tree", () => {
    expect(GitDataTreeRequestSchema.parse({ baseTree: "abc", entries })).toEqual({ tree: entries, base_tree: "abc" });
  });

  it("omits base_tree when there is no base tree", () => {
    expect(Object.keys(GitDataTreeRequestSchema.parse({ baseTree: undefined, entries }))).toEqual(["tree"]);
  });
});
