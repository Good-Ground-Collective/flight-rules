import { describe, expect, it } from "vitest";
import { BlobSizeSchema } from "../blob-size.schema.js";

describe("BlobSizeSchema", () => {
  it("reads a byte count", () => {
    expect(BlobSizeSchema.parse("0")).toBe(0);
    expect(BlobSizeSchema.parse("52428801")).toBe(52428801);
  });

  it.each(["", "abc", "-1", "1.5", "12 bytes"])("rejects %j instead of returning NaN", (output) => {
    expect(() => BlobSizeSchema.parse(output)).toThrow();
  });
});
