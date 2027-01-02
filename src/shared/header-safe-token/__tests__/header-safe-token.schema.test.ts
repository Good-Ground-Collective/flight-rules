import { describe, expect, it } from "vitest";
import { HeaderSafeTokenSchema } from "../header-safe-token.schema.js";

describe("HeaderSafeTokenSchema", () => {
  it.each([
    ["nothing", ""],
    ["an inner space", "made up"],
    ["an inner newline", "made\nup"],
    ["a trailing newline", "made-up\n"],
    ["a character outside ASCII", "made-\u00fcp"],
  ])("refuses %s", (_, value) => {
    expect(HeaderSafeTokenSchema.safeParse(value).success).toBe(false);
  });

  it("accepts a run of printable characters", () => {
    expect(HeaderSafeTokenSchema.parse("made-up_123.~!")).toBe("made-up_123.~!");
  });
});
