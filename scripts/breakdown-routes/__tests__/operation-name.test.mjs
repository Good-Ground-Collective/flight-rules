import { describe, expect, it } from "vitest";
import { operationName } from "../operation-name.mjs";

describe("the operation of a command line", () => {
  it.each([
    ["a command in a group", ["ticket", "create", "--title", "x"], "ticket-create"],
    ["a command with an argument and no group", ["doc", "layered-body-format"], "doc"],
    ["a command followed by an option", ["check", "--workflow", "break-down-work"], "check"],
  ])("is named for %s", (_, words, name) => {
    expect(operationName(words)).toBe(name);
  });
});
