import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FlightRulesHome } from "../flight-rules-home.js";

describe("FlightRulesHome", () => {
  it("uses FLIGHT_RULES_HOME when set", () => {
    const home = new FlightRulesHome({ env: { FLIGHT_RULES_HOME: "/custom/state" }, home: "/users/me" });
    expect(home.root()).toBe("/custom/state");
    expect(home.path("missions", "runs")).toBe(join("/custom/state", "missions", "runs"));
  });

  it("falls back to .flight-rules in the home directory when unset or empty", () => {
    expect(new FlightRulesHome({ env: {}, home: "/users/me" }).root()).toBe(join("/users/me", ".flight-rules"));
    expect(new FlightRulesHome({ env: { FLIGHT_RULES_HOME: "" }, home: "/users/me" }).root()).toBe(join("/users/me", ".flight-rules"));
  });

  it("defaults the home directory to the user's", () => {
    expect(new FlightRulesHome({ env: {} }).root()).toMatch(/\.flight-rules$/);
  });
});
