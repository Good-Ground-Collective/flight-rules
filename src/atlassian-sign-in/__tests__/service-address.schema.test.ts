import { describe, expect, it } from "vitest";
import { ServiceAddressSchema } from "../service-address.schema.js";

describe("an address that may be told secrets", () => {
  it.each(["https://sign-in.example.invalid/a", "http://127.0.0.1:8080/a"])("takes %s, dropping a trailing slash", (address) => {
    expect(ServiceAddressSchema.parse(`${address}/`)).toBe(address);
  });

  it.each(["http://sign-in.example.invalid", "http://localhost:8080", "ftp://127.0.0.1", "not an address", ""])(
    "refuses '%s' without throwing",
    (address) => {
      expect(ServiceAddressSchema.safeParse(address).success).toBe(false);
    },
  );
});
